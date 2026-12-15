# Minikube Production Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deploy login-monitoring to minikube from one image, as 3 replicas behind a Service, with MongoDB in its own configuration.

**Architecture:** A multi-stage Dockerfile builds the client and ships it inside the server image. Kustomize ties `k8s/mongo/` (StatefulSet, headless Service, generated Secret, first-start script, NetworkPolicy) and `k8s/app/` (Deployment, LoadBalancer Service, PodDisruptionBudget) into one `kubectl apply -k k8s`.

**Tech Stack:** Docker multi-stage build, `node:26-alpine`, `mongo:8.0`, Kubernetes 1.37 on minikube 1.39 (docker driver, containerd, kindnet), kustomize 5.8 through kubectl.

**Spec:** `docs/superpowers/specs/2026-12-09-minikube-deployment-design.md`

## Global Constraints

- No changes to `server/src` or `client/src`.
- No comments in new files (repo style); explanations go in the README.
- Namespace `login-monitoring`, Pod Security level `restricted` (enforce and warn).
- Labels: `app.kubernetes.io/name: mongo` and `app.kubernetes.io/name: login-monitoring`; selectors use only that label.
- Image `login-monitoring:1.0.0`, `imagePullPolicy: IfNotPresent`, built with `minikube image build`.
- Secret `mongo-credentials` keys: `MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD`, `MONGO_APP_USERNAME`, `MONGO_APP_PASSWORD`; generated from gitignored `k8s/mongo/credentials.env` with `disableNameSuffixHash: true`.
- App `MONGO_URI`: `mongodb://$(MONGO_APP_USERNAME):$(MONGO_APP_PASSWORD)@mongo:27017/login-monitoring`.
- Passwords are never printed in command output or chat.
- No commits; the user commits.

## Review Focus

1. A MongoDB outage must leave app pods running but NotReady, and they must recover when it returns (Task 3, Step 8).
2. Deleting the MongoDB pod must keep users and data, since they live on the volume (Task 3, Step 7).
3. On a network plugin that ignores NetworkPolicy, any pod can reach MongoDB: test enforcement (Task 3, Step 6), say what was found in the README (Task 4).
4. Passwords with `@ : / %` would break `MONGO_URI`: README says letters and digits only (Task 4).
5. Editing `credentials.env` after the first start changes no MongoDB users: README says so (Task 4).

---

### Task 1: Image

**Files:**
- Create: `Dockerfile`, `.dockerignore`

**Interfaces:**
- Produces: image `login-monitoring:1.0.0` inside minikube; WORKDIR `/app/server`; CMD `node src/index.js`; uid 1000; port 3000.

- [ ] **Step 1:** `minikube image build -t login-monitoring:1.0.0 .` fails: no Dockerfile.
- [ ] **Step 2:** `.dockerignore` excludes `**/node_modules`, `**/dist`, `**/.env`, `.git`, `.claude`, `docs`, `k8s`, `README.md`.
- [ ] **Step 3:** `Dockerfile`: stage `client` on `node:26-alpine` (WORKDIR `/app/client`, copy package files, `npm ci`, copy `client/`, `npm run build`). Final stage on `node:26-alpine`: `apk add --no-cache tini`, `NODE_ENV=production`, WORKDIR `/app/server`, `npm ci --omit=dev && npm cache clean --force`, copy `server/src`, copy `/app/client/dist` from `client`, `USER node`, `EXPOSE 3000`, `ENTRYPOINT ["/sbin/tini", "--"]`, `CMD ["node", "src/index.js"]`.
- [ ] **Step 4:** the build succeeds and `minikube image ls` lists `docker.io/library/login-monitoring:1.0.0`.

### Task 2: MongoDB configuration

**Files:**
- Create: `k8s/kustomization.yaml` (namespace and `mongo` for now), `k8s/namespace.yaml`
- Create: `k8s/mongo/kustomization.yaml`, `credentials.env.example`, `create-app-user.js`, `statefulset.yaml`, `service.yaml`, `networkpolicy.yaml`
- Modify: `.gitignore` (add `credentials.env`)

**Interfaces:**
- Produces: Secret `mongo-credentials`; headless Service `mongo` on 27017; database `login-monitoring` with the app user (`readWrite` on `login-monitoring`, authenticated against `login-monitoring`).

- [ ] **Step 1:** `kubectl kustomize k8s` fails: `credentials.env` is missing.
- [ ] **Step 2:** Write the files. StatefulSet `mongo`: serviceName `mongo`, `mongo:8.0`, args `mongod --wiredTigerCacheSizeGB 0.25`, env `MONGO_INITDB_DATABASE=login-monitoring` plus envFrom `mongo-credentials`, requests 250m CPU and 512Mi, memory limit 1Gi, uid, gid and fsGroup 999, read-only root filesystem with an emptyDir at `/tmp`, ConfigMap `mongo-init` at `/docker-entrypoint-initdb.d`, volume claim template `data` (1Gi, ReadWriteOnce) at `/data/db`, TCP startup, readiness and liveness probes. The script calls `db.createUser` with `process.env.MONGO_APP_USERNAME` and `process.env.MONGO_APP_PASSWORD` and role `readWrite` on `db.getName()`. NetworkPolicy admits only `app.kubernetes.io/name: login-monitoring` on TCP 27017.
- [ ] **Step 3:** Create `k8s/mongo/credentials.env` with `openssl rand -hex 24` passwords, without printing them.
- [ ] **Step 4:** `kubectl kustomize k8s` renders; `kubectl apply --dry-run=server -k k8s` reports no errors and no Pod Security warnings.
- [ ] **Step 5:** `kubectl apply -k k8s`; `kubectl -n login-monitoring rollout status statefulset/mongo` completes; the logs show the script ran without errors.
- [ ] **Step 6:** In `mongo-0`, mongosh as the app user against `login-monitoring` shows role `readWrite` on `login-monitoring`; writing to another database is refused.
- [ ] **Step 7:** `git status --short` does not list `credentials.env`.

### Task 3: App configuration

**Files:**
- Create: `k8s/app/kustomization.yaml`, `deployment.yaml`, `service.yaml`, `poddisruptionbudget.yaml`
- Modify: `k8s/kustomization.yaml` (add `app`)

**Interfaces:**
- Consumes: image from Task 1; Secret keys and Service `mongo` from Task 2.

- [ ] **Step 1:** Write the files. Deployment `login-monitoring`: 3 replicas, maxSurge 1, maxUnavailable 0, preStop sleep 5 s, readiness `GET /api/health` on port `http`, liveness TCP on `http`, requests 100m CPU and 128Mi, memory limit 256Mi, uid and gid 1000, read-only root filesystem, `automountServiceAccountToken: false`, topology spread by hostname with `ScheduleAnyway`, env `PORT=3000`, the two app-user Secret keys and `MONGO_URI`. Service: LoadBalancer, `externalTrafficPolicy: Local`, port 80 named `http` to target `http`. PodDisruptionBudget: maxUnavailable 1.
- [ ] **Step 2:** `kubectl apply --dry-run=server -k k8s` is clean; `kubectl apply -k k8s`; rollout status shows 3/3 ready; the Service's EndpointSlice lists 3 ready addresses.
- [ ] **Step 3:** Through `minikube service --url`: `GET /` returns the built `index.html`; `GET /api/health` returns 200 `{"status":"ok","database":"connected"}`.
- [ ] **Step 4:** `kubectl exec deploy/login-monitoring -- node src/seed.js` creates an admin; `POST /api/login` with the right password returns 200 with `role: admin`; 5 wrong passwords for another user return 401 four times, then 429.
- [ ] **Step 5:** Requests through the Service show up in all 3 pods' logs.
- [ ] **Step 6:** A pod in `default`, and an unlabeled pod in `login-monitoring`, try TCP to `mongo.login-monitoring:27017`: refused or timed out if kindnet enforces policies.
- [ ] **Step 7:** Delete `mongo-0`; it returns and the admin login still returns 200.
- [ ] **Step 8:** Scale `mongo` to 0: app pods go NotReady with unchanged restart counts. Scale back to 1: they return to Ready.

### Task 4: README

**Files:**
- Modify: `README.md` (new "Kubernetes (minikube)" section after "Run")

- [ ] **Step 1:** Write the section: what `k8s/` holds; the five steps (build the image, credentials, apply and wait, create a user with `kubectl exec`, `minikube service`); notes for Review Focus 3 to 5, shipping a new image tag, and `kubectl delete -k k8s` deleting the data.
- [ ] **Step 2:** Run the README commands in order against the cluster; all succeed.

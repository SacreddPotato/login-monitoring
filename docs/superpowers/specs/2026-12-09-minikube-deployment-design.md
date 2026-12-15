# Minikube production deployment: design

Date: 2026-12-09. Status: approved.

## Intent

Run login-monitoring on minikube the way it would run in production. The repo is the
workload for cloud demos (see README), so the configuration should show production
practice while staying small enough to read.

## Goals

- One container image: the client is built in an earlier stage and served by the Express server.
- 3 replicas of the app behind one Service.
- MongoDB in its own configuration, with its Secret, volume and Service.
- No app code changes: the server already serves `client/dist`, keeps no state and has `/api/health`.

## Non-goals

Helm, Ingress, TLS, a MongoDB replica set, backups, publishing the image to a registry.

## Anti-goals

- Passwords committed to git.
- The app connecting to MongoDB as root.
- A MongoDB outage restarting app pods.

## Approaches

1. **Plain manifests tied together with kustomize (picked).** Built into kubectl. Its
   `secretGenerator` reads a gitignored env file, so passwords stay out of git. One command
   deploys everything while MongoDB and the app stay in separate directories.
2. Helm chart: templating and an extra tool for a single environment.
3. Plain YAML with a committed Secret: simplest, but puts passwords in git.

## Design

- `Dockerfile` at the repo root, multi-stage on `node:26-alpine` (matches local Node 26).
  Stage 1 runs `npm ci` and `vite build` in `client/`. Stage 2 installs the server with
  `npm ci --omit=dev` and copies `client/dist` to `/app/client/dist`, the path
  `server/src/index.js` already serves. Runs as the non-root `node` user with tini as PID 1,
  so SIGTERM stops the process. `.dockerignore` keeps `node_modules`, `dist` and `.env` out.
- `k8s/kustomization.yaml` and `k8s/namespace.yaml`: namespace `login-monitoring` with the
  restricted Pod Security level; includes `mongo/` and `app/`.
- `k8s/mongo/`: StatefulSet (`mongo:8.0`, 1 replica, 1Gi volume claim on the default storage
  class, WiredTiger cache 0.25 GB under a 1Gi memory limit, uid 999, read-only root
  filesystem); headless Service `mongo` on 27017; Secret `mongo-credentials` generated from
  a gitignored `credentials.env` (root user and app user); ConfigMap with a first-start
  script that creates the app user with `readWrite` on `login-monitoring` only;
  NetworkPolicy that admits only app pods on 27017.
- `k8s/app/`: Deployment with 3 replicas (maxUnavailable 0, maxSurge 1, preStop sleep so a
  pod leaves the Service before it stops, readiness `GET /api/health`, liveness on the TCP
  port, requests and limits, uid 1000, read-only root filesystem, soft spread across nodes).
  `MONGO_URI` is assembled from the app-user keys in `mongo-credentials`, so each password
  lives in one file. Service of type LoadBalancer, port 80 to 3000, with
  `externalTrafficPolicy: Local` so the IPs recorded for failed logins are client IPs.
  PodDisruptionBudget with maxUnavailable 1.
- The image reaches the cluster with `minikube image build` (the cluster runs containerd),
  pinned tag `1.0.0`, `imagePullPolicy: IfNotPresent`.
- README: a Kubernetes section covering build, credentials, deploy, creating the admin user
  with `kubectl exec`, and opening the app with `minikube service`.

## Left to the builder

Probe timings, resource numbers, README wording.

## Calls made without asking

- Base images `node:26-alpine` and `mongo:8.0`.
- Kept the running cluster (kindnet networking) instead of recreating it with Calico.
  Whether kindnet enforces the NetworkPolicy is tested after deploying, not assumed.
- No comments in the new files, matching the repo's style; explanations go in the README.

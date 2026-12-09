# login-monitoring

A deliberately tiny login app: a React page, an Express API and MongoDB. It is the
workload for cloud demos (VM, Docker, Kubernetes, hybrid), so the server keeps no
state of its own and takes all its settings from environment variables.

```
client/   React + Vite, axios for API calls: a single login page
server/   Express API with Mongoose models; also serves the built page from client/dist
k8s/      Kubernetes configuration for minikube; Dockerfile builds the one image it runs
```

## Requirements

- Node.js 22.9 or newer
- A MongoDB server. If you don't have one and Docker is running:

  ```
  docker run -d --name login-mongo -p 27017:27017 mongo:8
  ```

## Configuration

The server reads these environment variables. For local runs, put them in
`server/.env` (copy `server/.env.example`).

| Variable    | Required | Example                                      |
|-------------|----------|----------------------------------------------|
| `MONGO_URI` | yes      | `mongodb://127.0.0.1:27017/login-monitoring` |
| `PORT`      | no       | `3000` (the default)                         |

Put the database name in the URI path, as in the example; without one, MongoDB uses `test`.

## Install and create a user

```
cd server
npm install
cp .env.example .env               # then set MONGO_URI
npm run seed <username> <password>
```

```
cd client
npm install
```

There is no sign-up page: `npm run seed` creates a user, or resets the password of an existing one.

## Run

**Development**: two terminals, both reload on save.

```
cd server
npm run dev        # API on http://localhost:3000
```

```
cd client
npm run dev        # page on http://localhost:5173, forwards /api to :3000
```

**Production-style**: one process serves the page and the API.

```
cd client
npm run build
cd ../server
npm start          # http://localhost:3000
```

## Kubernetes (minikube)

`Dockerfile` builds a single image: a first stage builds the React page, and the final stage
copies it into the server, which serves the page and the API. `k8s/` runs that image as 3
replicas behind a Service, with MongoDB configured on its own:

```
k8s/
  kustomization.yaml   deploys both parts into the login-monitoring namespace
  mongo/               StatefulSet with a 1Gi volume, headless Service, Secret, first-start
                       scripts that create the app's database user, an admin and 20 mock
                       users, NetworkPolicy
  app/                 Deployment (3 replicas), LoadBalancer Service, PodDisruptionBudget
```

With minikube running:

1. Build the image inside minikube:

   ```
   minikube image build -t login-monitoring:1.0.0 .
   ```

2. Create the MongoDB credentials file, then set both passwords in it before you deploy.
   Use letters and digits only, because the app's password goes into a connection URL.
   git ignores this file.

   ```
   cp k8s/mongo/credentials.env.example k8s/mongo/credentials.env
   ```

3. Deploy, then wait for MongoDB and the app:

   ```
   kubectl apply -k k8s
   kubectl -n login-monitoring rollout status statefulset/mongo
   kubectl -n login-monitoring rollout status deployment/login-monitoring
   ```

4. Open the app. With the Docker driver on Windows, keep this terminal open while you use it:

   ```
   minikube service login-monitoring -n login-monitoring
   ```

   Or run `minikube tunnel` in another terminal, and the Service gets an external IP.

5. Log in. On its first start, MongoDB creates an admin, `admin` with password `admin`, and
   20 mock users whose password is `password`: `alice`, `bob`, `carol`, `dave`, `erin`,
   `frank`, `grace`, `heidi`, `ivan`, `judy`, `mallory`, `niaj`, `olivia`, `peggy`, `rupert`,
   `sybil`, `trent`, `victor`, `walter` and `wendy`.

   To add a user or change a password, run the seed script in one of the app's pods. As with
   `npm run seed`, a name containing `admin` gets the admin role. Change the admin's password
   before anyone else can reach the app:

   ```
   kubectl -n login-monitoring exec deploy/login-monitoring -- node src/seed.js <username> <password>
   ```

How it behaves:

- A pod gets traffic only once its `/api/health` reaches MongoDB. While MongoDB is down,
  logins fail; after about 30 seconds the pods leave the Service, and they rejoin once
  MongoDB is back. They are not restarted.
- MongoDB runs its first-start scripts only when its volume is empty: they create its
  database users, the admin and the mock users. Editing `credentials.env` or
  `seed-users.js` afterwards changes no user: to start over, delete everything and deploy
  again.
- The app logs in to MongoDB as its own user, which can only read and write the
  `login-monitoring` database. The NetworkPolicy lets only the app's pods connect to
  MongoDB; it needs a network plugin that enforces policies, such as kindnet, minikube's
  default with containerd.
- The namespace enforces the `restricted` Pod Security level, so any pod you add there must
  run as a non-root user.
- Each pod logs separately: `kubectl -n login-monitoring logs -l app.kubernetes.io/name=login-monitoring --prefix --tail=-1`
  shows the logs of all three; search it for `FLAGGED`.
- To ship a new build, build it with a new tag, set that tag in `k8s/app/deployment.yaml`
  and run `kubectl apply -k k8s` again. Pods are replaced one at a time.
- `kubectl delete -k k8s` deletes everything, MongoDB's data included.

## API

| Request            | What it does |
|--------------------|--------------|
| `POST /api/login`  | Body `{ "username": "...", "password": "..." }`. Returns `{ "username": "..." }` when the credentials match, 401 when they don't, 429 while the username is blocked. |
| `GET /api/health`  | 200 when MongoDB answers a ping, 503 when it doesn't. |

## Flagging repeated failures

Each failed login is saved in the `loginattempts` collection, which MongoDB empties of
entries older than 15 minutes. When a username reaches 5 failures in that window, the
server saves a document in `flags`, logs a `FLAGGED` line and blocks that username for
15 minutes (logins return 429, even with the right password). Flagging keeps the login
attempt records; failures after the most recent flag start the next counting window.
Successful logins do not clear recorded attempts; the records expire after 15 minutes.
Flags are kept as history; delete a user's flag to unblock them early.

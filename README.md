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

## Run with Docker Compose

With Docker running, start the app and MongoDB from the repository root:

```
docker compose up --build -d
```

Once the services are healthy, open <http://localhost:3000>. The app serves both
the React page and the API. To create a login, run this once, replacing the
arguments with your username and password:

```
docker compose exec app node src/seed.js <username> <password>
```

View service status and app logs with `docker compose ps` and
`docker compose logs -f app`. Stop the services with:

```
docker compose down
```

MongoDB data is kept in the `mongo_data` Docker volume when you stop the
services. To also delete that data, use `docker compose down -v`.

## Kubernetes (minikube)

`Dockerfile` builds a single image: a first stage builds the React page, and the final stage
copies it into the server, which serves the page and the API. `k8s/` runs that image as 3
replicas behind a Service, with MongoDB configured on its own:

```
k8s/
  app/     Deployment (3 replicas) and LoadBalancer Service
  mongo/   Deployment, Service, NetworkPolicy, credentials.env.example for the Secret, and
           init/ with the first-start scripts that create the app's database user, an admin
           and 20 mock users
```

With minikube running:

1. Build the image inside minikube:

   ```
   minikube image build -t login-monitoring:1.0.0 .
   ```

2. Create the MongoDB credentials file and set both passwords in it. Use letters and digits
   only, because the app's password goes into a connection URL. git ignores this file.

   ```
   cp k8s/mongo/credentials.env.example k8s/mongo/credentials.env
   ```

3. Load the credentials into a Secret and the first-start scripts into a ConfigMap:

   ```
   kubectl create secret generic mongo-credentials --from-env-file=k8s/mongo/credentials.env
   kubectl create configmap mongo-init --from-file=k8s/mongo/init
   ```

4. Deploy, then wait for the pods to start:

   ```
   kubectl apply -R -f k8s
   kubectl rollout status deployment/mongo
   kubectl rollout status deployment/login-monitoring
   ```

5. Open the app. With the Docker driver on Windows, keep this terminal open while you use it:

   ```
   minikube service login-monitoring
   ```

   Or run `minikube tunnel` in another terminal, and the Service gets an external IP.

6. Log in. On its first start, MongoDB creates an admin, `admin` with password `admin`, and
   20 mock users whose password is `password`: `alice`, `bob`, `carol`, `dave`, `erin`,
   `frank`, `grace`, `heidi`, `ivan`, `judy`, `mallory`, `niaj`, `olivia`, `peggy`, `rupert`,
   `sybil`, `trent`, `victor`, `walter` and `wendy`.

   To add a user or change a password, run the seed script in one of the app's pods. As with
   `npm run seed`, a name containing `admin` gets the admin role. Change the admin's password
   before anyone else can reach the app:

   ```
   kubectl exec deploy/login-monitoring -- node src/seed.js <username> <password>
   ```

How it behaves:

- Everything goes into your current namespace, `default` unless you changed it.
- The app connects to MongoDB a few seconds after both start, and reconnects by itself if
  MongoDB restarts. Until it is connected, logins fail.
- MongoDB keeps its data in `/data/login-monitoring` on the minikube node, so the data
  survives pod restarts and redeploys until `minikube delete`. MongoDB runs the first-start
  scripts only while that folder is empty.
- The Secret and the ConfigMap are copies: editing `credentials.env` or the scripts later
  changes nothing. To start over, delete everything, the data included:
  `kubectl delete -R -f k8s`, `kubectl delete secret/mongo-credentials configmap/mongo-init`
  and `minikube ssh -- sudo rm -rf /data/login-monitoring`. Then deploy again from step 3.
- The app logs in to MongoDB as its own user, which can only read and write the
  `login-monitoring` database. The NetworkPolicy lets only the app's pods connect to
  MongoDB; it needs a network plugin that enforces policies, such as kindnet, minikube's
  default with containerd.
- Each pod logs separately: `kubectl logs -l app=login-monitoring --prefix --tail=-1` shows
  the logs of all three; search it for `FLAGGED`.
- To ship a new build, build it with a new tag, set that tag in `k8s/app/deployment.yaml`
  and run `kubectl apply -R -f k8s` again. Pods are replaced one at a time.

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

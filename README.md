# login-monitoring

A deliberately tiny login app: a React page, an Express API and MongoDB. It is the
workload for cloud demos (VM, Docker, Kubernetes, hybrid), so the server keeps no
state of its own and takes all its settings from environment variables.

```
client/   React + Vite, axios for API calls: a single login page
server/   Express API with Mongoose models; also serves the built page from client/dist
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

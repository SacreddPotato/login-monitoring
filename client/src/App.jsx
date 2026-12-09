import { useState, useEffect } from "react";
import { login } from "./api.js";
import AdminPanel from "./AdminPanel.jsx";

const LoginForm = ({
  handleLogin,
  setUsername,
  setPassword,
  username,
  password,
}) => {
  return (
    <>
      <h1>Log in</h1>
      <form onSubmit={handleLogin}>
        <label>
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <button type="submit">Log in</button>
      </form>
    </>
  );
};

const UserPanel = ({ user, setUser }) => {
  return (
    <>
      <h1>Welcome, {user.username}</h1>
      <p>You are logged in.</p>
      <button onClick={() => setUser(null)}>Log out</button>
    </>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const userSession = localStorage.getItem("user");
    if (userSession) {
      setUser(JSON.parse(userSession));
    }
  }, [])

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    try {
      const loggedInUser = await login(username.trim(), password.trim());
      setUser(loggedInUser);
      localStorage.setItem("user", JSON.stringify(loggedInUser));
    } catch (err) {
      if (!err.response) setError("Could not reach the server");
      else
        setError(
          err.response.data?.error ||
            `Login failed (HTTP ${err.response.status})`,
        );
    } finally {
      setUsername("");
      setPassword("");
    }
  }

  return (
    <main>
      {user && user.role !== "admin" && <UserPanel user={user} setUser={setUser} />}
      {!user && <LoginForm
        handleLogin={handleLogin}
        setUsername={setUsername}
        setPassword={setPassword}
        username={username}
        password={password}
      />}
      {user && user.role === "admin" && <><AdminPanel /><button onClick={() => setUser(null)}>logout</button></>}
      {error && <p>{error}</p>}
    </main>
  );
}

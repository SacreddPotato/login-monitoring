import { useState, useEffect } from "react";
import { getFlags, getLoginAttempts } from "./api.js";

export default function AdminPanel() {
    const [loginAttempts, setLoginAttempts] = useState([]);
    const [flags, setFlags] = useState([]);

    useEffect( () => {
        getLoginAttempts().then((res) => setLoginAttempts(res));
        getFlags().then((res) => setFlags(res));
    }, [])

    console.log("loginAttempts", loginAttempts);
    console.log("flags", flags);
    return (
        <div className="admin-panel">
            <h1>Admin Panel</h1>
            <h2>Login Attempts</h2>
            <table>
                <thead>
                    <tr>
                        <th>Username</th>
                        <th>IP Address</th>
                        <th>Timestamp</th>
                    </tr>
                </thead>
                <tbody>
                    {loginAttempts.map((attempt) => (
                        <tr key={attempt._id}>
                            <td>{attempt.username}</td>
                            <td>{attempt.ip}</td>
                            <td>{new Date(attempt.createdAt).toLocaleString()}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <h2>Flags</h2>
            <table>
                <thead>
                    <tr>
                        <th>Username</th>
                        <th>IP Address</th>
                        <th>Failures</th>
                        <th>Blocked Until</th>
                    </tr>
                </thead>
                <tbody>
                    {flags.map((flag) => (
                        <tr key={flag._id}>
                            <td>{flag.username}</td>
                            <td>{flag.ip}</td>
                            <td>{flag.failures}</td>
                            <td>{new Date(flag.blockedUntil).toLocaleString()}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}   
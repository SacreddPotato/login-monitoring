import axios from 'axios';

const api = axios.create({ baseURL: '/api' });

const login = (username, password) =>
  api.post('/login', { username, password }).then((res) => res.data);

const getFlags = () => api.get('/flags').then((res) => res.data);

const getLoginAttempts = () => api.get('/login-attempts').then((res) => res.data);

export { login, getFlags, getLoginAttempts };
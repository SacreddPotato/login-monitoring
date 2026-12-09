const mockPasswordHash = '$2b$10$SRlYBZTCNUWpP1flHQN4kutQxPjWD93he5XdGGkHcGLipMBByn9w.';
const adminPasswordHash = '$2b$10$cBURJVzUFd7rHDt7BKbKL.YlKcgnjQVLXirSQyk87WLFnsBy.Tnvu';
const mockUsernames = [
  'alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'grace', 'heidi', 'ivan', 'judy',
  'mallory', 'niaj', 'olivia', 'peggy', 'rupert', 'sybil', 'trent', 'victor', 'walter', 'wendy',
];

db.users.insertMany([
  { username: 'admin', passwordHash: adminPasswordHash, role: 'admin' },
  ...mockUsernames.map((username) => ({ username, passwordHash: mockPasswordHash, role: 'user' })),
]);

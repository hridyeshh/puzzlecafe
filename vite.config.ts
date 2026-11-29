// The backend in dev: /api goes to puzzlecafe-backend on :8080 (`make dev` there); `vite preview` inherits it.
export default { server: { proxy: { '/api': 'http://localhost:8080' } } };

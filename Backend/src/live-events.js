const clients = new Set();
const routes = [
  [/^\/auth\/logout\/?$/, ['activity']],
  [/^\/tramite\/(inventarios|papelera)(\/|$)/, ['records', 'activity'], /\/vista-restauracion\/?$/],
  [/^\/transferencias\/configuracion\/?$/, ['settings', 'activity']],
  [/^\/transferencias(\/|$)/, ['transfers', 'records', 'notices', 'activity']],
  [/^\/ubicaciones-fisicas(\/|$)/, ['settings', 'records', 'transfers', 'activity'], /\/ocupacion\/?$/],
  [/^\/concentracion(\/|$)/, ['records', 'activity']],
  [/^\/prestamos(\/|$)/, ['loans', 'records', 'notices', 'activity'], /^\/prestamos\/concentrado\.xlsx\/?$/],
  [/^\/bajas(\/|$)/, ['disposals', 'records', 'activity']],
  [/^\/users(\/|$)/, ['users', 'catalog', 'activity']],
  [/^\/(admin-catalog|catalogos)(\/|$)/, ['catalog', 'records', 'users', 'activity']],
  [/^\/inicio\/notificaciones\/revisadas\/?$/, ['notices']],
];

export function publishLiveChange(topics, userId) {
  const message = `event: change\ndata: ${JSON.stringify(topics)}\n\n`;
  for (const client of clients) {
    if (client.response.writableEnded || client.response.destroyed) continue;
    if (userId !== undefined && String(userId) !== client.userId) continue;
    if (!client.response.write(message)) client.response.end();
  }
}

export function observeLiveWrites(req, res, next) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const path = req.path;
    const route = routes.find(([match]) => match.test(path));
    res.once('finish', () => {
      if (!req.auth || res.statusCode < 200 || res.statusCode >= 300) return;
      const { user, sessionId } = req.auth;
      if (route && !route[2]?.test(path)) {
        publishLiveChange(route[1], route[1][0] === 'notices' ? user.id : undefined);
      }
      const editedUser = req.method === 'PUT' && /^\/users\/(\d+)\/?$/.exec(path);
      for (const client of clients) {
        if ((editedUser && client.userId === editedUser[1]) ||
            (path === '/auth/logout' && client.sessionId === sessionId) ||
            (path === '/auth/change-password' && client.userId === String(user.id) && client.sessionId !== sessionId)) {
          client.response.end();
        }
      }
    });
  }
  next();
}

export function openLiveStream(req, res) {
  if (req.auth.user.mustChangePassword) return res.sendStatus(403);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'private, no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const client = { response: res, userId: String(req.auth.user.id), sessionId: req.auth.sessionId };
  clients.add(client);
  res.write('retry: 3000\nevent: ready\ndata: {}\n\n');
  // Los comentarios mantienen abierto el canal. No provocan peticiones ni lecturas.
  const heartbeat = setInterval(() => {
    if (!res.write(': conexión activa\n\n')) res.end();
  }, 25000);
  const expiry = setTimeout(() => res.end(), Math.max(0, req.auth.expiresAt - Date.now()));
  res.once('close', () => {
    clearInterval(heartbeat);
    clearTimeout(expiry);
    clients.delete(client);
  });
}

export function closeLiveStreams() {
  for (const client of clients) client.response.end();
}

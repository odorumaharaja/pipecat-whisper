const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// Serve static assets from the public directory
app.use(express.static(PUBLIC_DIR));

// Maintain compatibility for /static/* asset paths used in legacy templates
app.use('/static', express.static(PUBLIC_DIR));

// Page routes
app.get('/', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.get('/minimal', (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'minimal.html'));
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'pipecat-frontend' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Frontend] Server listening on http://0.0.0.0:${PORT}`);
});

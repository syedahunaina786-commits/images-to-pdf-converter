const express = require('express');
const path = require('path');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/status', (req, res) => {
  res.json({
    status: 'online',
    mode: 'client-side-ephemeral',
    ttlSeconds: 0,
    tools: [
      'Images to PDF Converter',
      'PDF Merger',
      'PDF Splitter',
      'PDF Compressor',
      'PDF Rotator',
      'PDF to Images',
      'Watermark Adder',
      'Watermark Remover'
    ]
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`PDF & Image Tools Suite running at http://localhost:${PORT}`);
  });
}

module.exports = app;

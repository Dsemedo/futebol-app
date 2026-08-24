import 'dotenv/config'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import app from './app.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 8787)

// Local / Railway-style: serve the Vite build from this same process.
if (!process.env.VERCEL) {
  app.use(express.static(join(__dirname, '../dist')))
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(join(__dirname, '../dist/index.html'), (err) => {
      if (err) res.status(404).end()
    })
  })

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meu Racha API on http://0.0.0.0:${PORT}`)
  })
}

export default app

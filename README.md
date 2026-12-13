# Expense Tracker Backend

REST API for the Personal Business Expense Tracker built with **Node.js**, **Express.js**, and **MongoDB Atlas**.

## Setup

1. Copy `.env.example` to `.env` and fill in your `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
2. Install dependencies and start:
   ```bash
   npm install
   npm start
   ```
3. Run tests:
   ```bash
   npm test
   ```

## Render Deployment & UptimeRobot
- Root Directory: `.` (when deployed from this standalone repo)
- Build Command: `npm install`
- Start Command: `npm start`
- Health Check URL for UptimeRobot (10 min): `GET /api/health`

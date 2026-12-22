# Awaaz Khata

A voice-first business app for Pakistani shop owners. The owner logs in with a phone number, speaks a command, confirms it, and the app carries it out. Customers see their invoices, payments and reminders.

**Stack:** Node.js, Express, MongoDB, Kafka, Redis, Socket.IO, and Groq (speech-to-text and language model).

## Setup
Needs Node.js 22 or later and Docker Desktop.

    npm install
    cp .env.example .env        # set JWT_SECRET (and GROQ_API_KEY for voice)
    docker compose up -d
    npm start                   # http://localhost:3000
    npm run seed                # sample shops and customers

The login code is printed in the server console. Sample owners: 03110000001 to 03110000003. Sample customers: 03220000001 to 03220000008.

Without a Groq key the app runs in mock mode: open `/?test` and type simple English commands.

## Tests
`npm test` runs the unit tests. The others need the server running **without** a Groq key (`node --env-file=.env scripts/start-mock.js`):

    npm run test:api                  # API and tenant-isolation tests
    npx playwright install chromium   # first time only
    npm run test:e2e

## Other scripts
`npm run explain` (index evidence), `npm run load` (load test), `npm run evaluate` (speech accuracy; recordings are not in the repository).

## Known limitations
- Saraiki and Punjabi speech are processed with the Urdu speech setting.
- Screen text is mainly Urdu; other translations are partial and unverified.
- Sales do not reduce stock.
- Kafka consumers run inside the API process.

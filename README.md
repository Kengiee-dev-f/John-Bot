# John-Bot 2.0

A clean-slate Discord bot project. The previous bot features and modules have intentionally been removed from this branch.

## Requirements

- Node.js 22 or newer
- A Discord application and bot token

## Setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env`.
3. Set `DISCORD_TOKEN` and `CLIENT_ID`. Set `GUILD_ID` when developing with a single test server.
4. Start the bot with `npm start`.

## Hosting

Use Node.js 22, install command `npm install`, and startup command `npm start`.

Never commit `.env` or publish the bot token.

## Development

Run `npm run check` to perform JavaScript syntax checks on the entry-point files.

New features will be designed and added deliberately, one at a time.

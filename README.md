# Mafia

A social deduction game for 5–10 players with secret roles, optional daytime voice, and bots that bluff. Play on a phone or desktop.

## Play

- **Play with Bots** starts a solo game without a timer. Choose a role or take a random card. Try Detective first. Mention a bot by name in chat to question them once per day. Selecting a portrait and making an accusation can influence bot votes.
- **Create Room** opens a private table. Share the invite link or six-character code. Fill any spare seats with bots, set the discussion time, then start the game.
- **Join Room** takes a code. Use the pencil on the home screen to pick your alias and portrait.

At night the Mafia targets a player, the Doctor protects someone, and the Detective investigates. Civilians sleep. Tables of seven or more have two Mafia members. If their targets differ, the server chooses randomly between them.

At dawn the town learns who survived. Living players can speak or type until the timer expires or everyone is ready. The most votes eliminate a suspect. A tie or a winning skip spares everyone. The town wins when the last Mafia member is eliminated. The Mafia wins at parity with the town. Eliminated players spectate.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm test
npm start
```

Open [localhost:3000](http://localhost:3000). The start script builds the client before starting the server. For local multiplayer testing, open a second browser window with a separate session. Try two humans and three bots.

## Host a game for friends

[Deploy on Render](https://render.com/deploy?repo=https://github.com/abhix4/Mafia) using the included [Blueprint](render.yaml). For a private repository, connect it through Render’s **New → Blueprint** flow. Review the plan before deploying. Once the service is live, open its HTTPS address and create a room. A sleeping free service can take a little while to wake.

On another host, run `npm ci --include=dev && npm run build`, then `node server.js`. Use one persistent Node process behind HTTPS with WebSocket upgrades enabled. The server uses `PORT` (default 3000) and exposes `/health`. Static hosting alone cannot coordinate the rooms.

Game state and chat are in server memory. Refreshing the same tab reclaims your seat. If you disconnect, the next connected player takes over hosting. Bots cover absent players during a game. Empty rooms expire after five minutes. A server restart clears all rooms. Share room codes only with people you trust.

## Daytime voice

Choose **Join voice · Mic on** during a multiplayer discussion and allow microphone access. You can mute, unmute, or hang up. Voice closes automatically at voting. Joining again the next day is optional. Text chat works without microphone access.

- **Default WebRTC** connects players directly with no API key. Peers can learn each other’s network addresses. The default STUN server is `stun:stun.l.google.com:19302`. For restricted networks, set `ICE_SERVERS` to a JSON array of RTCIceServer entries with your TURN service. Browsers receive this configuration, so use short-lived credentials.
- **Daily.co** is optional. Set `DAILY_API_KEY` as a server environment secret and restart the server. The first voice request creates a private Daily room for that discussion. The server issues room-specific audio tokens that expire at the discussion deadline. It requests room deletion when discussion ends early. Daily usage may incur charges. Keep the key out of client settings and Git.

Use HTTPS outside localhost. If voice is blocked, check browser permissions and open the game directly in a tab. No recording feature is enabled.

import { PORT } from "./config.js";
import { createAppServer } from "./httpServer.js";
import { startLoop } from "./luxpowerClient.js";

const server = createAppServer();

server.listen(PORT, () => {
  console.log(`Luxpower server running at http://localhost:${PORT}/ (HTML) and /api (JSON)`);
  startLoop();
});
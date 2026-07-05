import express from "express";
import http from "node:http";
import "./db/database";
import { attachWebSockets } from "./ws/wsServer";
import { attachRoutes } from "./api/routes";

const app = express();
const server = http.createServer(app);

attachRoutes(app);
attachWebSockets(server);

process.on("uncaughtException", (err) => console.error("uncaught:", err));
process.on("unhandledRejection", (err) => console.error("unhandled:", err));

server.listen(8080, () => {
  console.log("Server is running on port 8080");
});

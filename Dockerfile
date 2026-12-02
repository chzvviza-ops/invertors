FROM node:22-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY server.js index.html style.css front.min.js ./

ENV PORT=3001
EXPOSE 3001

CMD ["node", "server.js"]

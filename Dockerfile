FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

COPY package.json ./
RUN npm install --omit=dev

COPY --chown=node:node server.js index.html style.css front.min.js ./

USER node

EXPOSE 3001

CMD ["node", "server.js"]

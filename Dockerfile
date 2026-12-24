FROM node:22-alpine

WORKDIR /app

# Baileys dependencies are pure JS; git is only needed if a dependency resolves via git
COPY package.json ./
RUN npm install --omit=dev

COPY src ./src
COPY birthdays.csv ./birthdays.csv

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/data

VOLUME ["/data"]
EXPOSE 3000

CMD ["node", "src/index.js"]

FROM apify/actor-node:20

COPY package*.json ./
RUN npm install --include=dev --audit=false

COPY . ./
RUN npm run build && npm prune --omit=dev

CMD ["npm", "run", "start:prod"]

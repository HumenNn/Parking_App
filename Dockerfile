ARG NODE_IMAGE=node:24-alpine
FROM ${NODE_IMAGE}

WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY db.js floorReports.js realtime.js seed.js server.js ./
COPY middleware ./middleware
COPY models ./models
COPY routes ./routes

USER node
EXPOSE 3000
CMD ["node", "server.js"]

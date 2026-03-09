# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Install root dependencies
COPY package.json ./
RUN npm install --production=false

# Build server
COPY server/package.json server/
RUN cd server && npm install

# Build client
COPY client/package.json client/
RUN cd client && npm install

COPY . .

RUN cd client && npm run build

# Production stage
FROM node:20-alpine

WORKDIR /app

# Install server production dependencies only
COPY server/package.json server/
RUN cd server && npm install --production

# Copy server source
COPY server/ server/

# Copy built client
COPY --from=builder /app/client/dist server/public

# Copy root files
COPY package.json .

# Copy startup script
COPY docker-entrypoint.sh .
RUN chmod +x docker-entrypoint.sh

# Create uploads dir
RUN mkdir -p uploads

EXPOSE 9000

ENV NODE_ENV=production

ENTRYPOINT ["./docker-entrypoint.sh"]

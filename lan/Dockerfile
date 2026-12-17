FROM oven/bun:1.1.38-slim
WORKDIR /app
COPY server.js index.html ./
ENV SINTRICKS_NO_BROWSER=1 \
    SINTRICKS_DATA=/tmp \
    LEADERBOARD_URL=https://sintricks-c8bef-default-rtdb.europe-west1.firebasedatabase.app/leaderboard.json
CMD ["bun", "server.js"]

const db = require("../src/db/pool");
const { runMigrations } = require("../src/db/migrate");

runMigrations(db)
  .catch((error) => {
    console.error(error.stack || error);
    process.exitCode = 1;
  })
  .finally(() => db.end());

import { defineConfig } from "prisma/config"

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // `prisma generate` needs no database, so a missing value is not an error here.
    url: process.env.DATABASE_URL ?? "mysql://honne:honne@localhost:3306/honne",
  },
})

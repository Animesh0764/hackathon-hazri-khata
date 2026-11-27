import { z } from "zod";

/** Treat empty strings and the placeholders from .env.example as "not set". */
const optionalSecret = z
  .string()
  .optional()
  .transform((v) => {
    const t = v?.trim();
    if (!t || t.startsWith("your-")) return undefined;
    return t;
  });

const ConfigSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_PATH: z.string().default("./data/hazri.db"),
  DEMO_MODE: z
    .string()
    .optional()
    .transform((v) => v === undefined || v === "true" || v === "1"),
  WEB_DIST: z.string().optional(),
  ANTHROPIC_API_KEY: optionalSecret,
  LLM_MODEL: z.string().default("claude-haiku-5-5"),
  SARVAM_API_KEY: optionalSecret,
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return ConfigSchema.parse(env);
}

-- Va en su propia migración: PostgreSQL no deja usar un valor nuevo de un ENUM
-- en la misma transacción que lo agrega.
ALTER TYPE "Role" ADD VALUE 'DEMO';

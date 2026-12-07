-- Retirada de encomenda sem QR/código (opção 3 da portaria), com motivo e auditoria.
ALTER TYPE "PackagePickupMethod" ADD VALUE IF NOT EXISTS 'MANUAL';

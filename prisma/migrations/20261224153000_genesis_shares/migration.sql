-- 创世节点改为份数制：每满 5 万 U 累计投入占 1 份，总量 300 份
ALTER TABLE "genesis_node" ADD COLUMN "shares" INTEGER NOT NULL DEFAULT 0;

-- 回填存量数据：已达标地址按累计投入折算份数（测试数据量小，无需处理超 300 上限）
UPDATE "genesis_node" SET "shares" = FLOOR("accumulated" / 50000) WHERE "qualified" = true;

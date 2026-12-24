-- 节点释放改为手动领取制：流水行加领取标记
-- 存量行全部标记已领取（这些代币此前已自动入账用户余额）
ALTER TABLE "node_release_log" ADD COLUMN "claimed" BOOLEAN NOT NULL DEFAULT false;
UPDATE "node_release_log" SET "claimed" = true;

-- reward_flow 来源类型支持节点释放领取
ALTER TYPE "RewardType" ADD VALUE IF NOT EXISTS 'NODE_RELEASE';

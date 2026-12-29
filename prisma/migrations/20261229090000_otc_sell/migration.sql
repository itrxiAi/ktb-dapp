-- 全 OTC 架构：闪兑卖出（OTC sell）支持
-- direction: buy=用户付U收KTB(原逻辑) / sell=用户付KTB收真U
-- fee_bps/fee_usdt: 卖出手续费（默认6%），兑付时按 1.5/1.5/3 记账分发
-- mirrored_at: 镜像交易 keeper 标记该单已反映到池子

ALTER TYPE "TokenType" ADD VALUE 'REAL_USDT';

ALTER TABLE "swap_order" ADD COLUMN "direction" TEXT NOT NULL DEFAULT 'buy';
ALTER TABLE "swap_order" ADD COLUMN "fee_bps" INTEGER;
ALTER TABLE "swap_order" ADD COLUMN "fee_usdt" DECIMAL(65,6);
ALTER TABLE "swap_order" ADD COLUMN "mirrored_at" TIMESTAMP(3);

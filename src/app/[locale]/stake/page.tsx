"use client";

import { useMemo, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { useStakeActions, useStakeData } from "@/utils/use-stake";
import {
  floorToDecimals,
  formatToken,
  formatTotal,
  toNum,
} from "@/utils/stake-client";
import { StakeOrderList } from "@/components/pages/stake/stake-order-list";
import { useUiText } from "@/utils/use-ui-text";

const innerBoxStyle: React.CSSProperties = {
  background: "rgba(5,15,70,0.7)",
  boxShadow: "inset 0 0 0.375rem rgba(93,73,255,0.22)",
};

/**
 * 活期質押 — 静态复刻视觉 + 中心化后端逻辑
 * 数据来源：/api/info/stake、/api/user/stake；质押=转账 KTB 到归集钱包后提交 txHash。
 */
export default function StakePage() {
  const router = useRouter();
  const tt = useUiText();
  const [amount, setAmount] = useState("");
  const { info, userStake, loading, ktbBalance, ktbBalanceReady, refetch } = useStakeData();
  const {
    pending,
    redeemingId,
    errorMessage,
    successMessage,
    clearMessages,
    submitStake,
    redeemOrder,
  } = useStakeActions(refetch);

  const totalStaking = toNum(info?.totalStaking);
  const tokenPrice = info?.tokenPrice ? toNum(info.tokenPrice) : null;
  const totalValue = tokenPrice != null ? totalStaking * tokenPrice : null;
  const activeStaked = toNum(userStake?.summary?.activeStaked);

  const rateBps = info?.rates?.FLEXIBLE?.total ?? 0;
  const parsedAmount = Number(amount);
  const amountValid = amount.trim() !== "" && Number.isFinite(parsedAmount) && parsedAmount > 0;
  const per6hReward = amountValid && rateBps > 0 ? (parsedAmount * rateBps) / 10000 / 1460 : null;
  const dailyRatePercent = rateBps > 0 ? (rateBps / 10000 / 365) * 100 : null;

  const flexibleOrders = useMemo(
    () => (userStake?.orders ?? []).filter((order) => order.stake_type === "FLEXIBLE"),
    [userStake],
  );

  const balanceText = !ktbBalanceReady
    ? "--"
    : ktbBalance == null
      ? "--"
      : formatToken(ktbBalance, 4);

  const handleMax = () => {
    if (ktbBalance != null && ktbBalance > 0) {
      setAmount(String(floorToDecimals(ktbBalance, 6)));
    }
  };

  const handleSubmit = async () => {
    const ok = await submitStake({
      stakeType: "FLEXIBLE",
      amount,
      collectionWallet: info?.collectionWallet,
      ktbTokenAddress: info?.ktbTokenAddress,
      ktbBalance,
    });
    if (ok) setAmount("");
  };

  return (
    <div
      className="mx-auto min-h-screen w-full max-w-[26.875rem] pb-[0.9375rem] text-white"
      style={{
        background: "#08064d url('/static/team/0.webp') center top / cover no-repeat",
      }}
    >
      <div className="px-[0.9375rem] pt-[0.9375rem]">
        {/* 全網質押匯總 */}
        <section
          className="rounded-[0.625rem] border border-[rgba(226,218,255,0.9)] px-[0.9375rem] py-[0.6875rem]"
          style={{
            background:
              "linear-gradient(145deg, rgba(14,21,86,0.95), rgba(4,12,65,0.96))",
            boxShadow:
              "inset 0 0 0.5625rem rgba(111,63,255,0.38), 0 0 0.375rem rgba(126,40,255,0.35)",
          }}
        >
          <div className="flex min-h-[1.9375rem] items-center justify-between">
            <span className="max-w-[65%] text-[0.8125rem] leading-[1.35] text-[#b8bfd5]">
              {tt('全網總質押 KTB')}
            </span>
            <span className="text-[1.125rem] font-semibold text-[#f4f2ff]">
              {loading && !info ? "--" : formatTotal(totalStaking, 2)}
            </span>
          </div>
          <div className="flex min-h-[1.9375rem] items-center justify-between">
            <span className="max-w-[65%] text-[0.8125rem] leading-[1.35] text-[#b8bfd5]">
              {tt('全網參與質押人數')}
            </span>
            <span className="text-[1.125rem] font-semibold text-[#f4f2ff]">
              {info ? (info.activeUsers ?? 0) : "--"}
            </span>
          </div>
          <div className="flex min-h-[1.9375rem] items-center justify-between">
            <span className="max-w-[65%] text-[0.8125rem] leading-[1.35] text-[#b8bfd5]">
              {tt('總質押 KTB 價值')}
            </span>
            <span className="text-[1.125rem] font-semibold text-[#f4f2ff]">
              {totalValue != null ? `$ ${formatTotal(totalValue, 2)}` : "--"}
            </span>
          </div>
        </section>

        {/* 當前個人質押 */}
        <section
          className="mt-[0.9375rem] flex h-[3.3125rem] items-center justify-between rounded-[0.625rem] border border-[rgba(226,218,255,0.9)] px-[0.9375rem]"
          style={{
            background:
              "linear-gradient(145deg, rgba(14,21,86,0.95), rgba(4,12,65,0.96))",
            boxShadow:
              "inset 0 0 0.5625rem rgba(111,63,255,0.38), 0 0 0.375rem rgba(126,40,255,0.35)",
          }}
        >
          <span className="max-w-[65%] text-[0.8125rem] leading-[1.35] text-[#b8bfd5]">
            {tt('當前個人質押 KTB')}
          </span>
          <span className="text-[1.1875rem] font-semibold text-[#bd5cff]">
            {userStake ? formatTotal(activeStaked, 2) : "0.00"}
          </span>
        </section>

        {/* 活期質押操作面板 */}
        <section
          className="mt-[0.9375rem] rounded-[0.625rem] border border-[rgba(226,218,255,0.9)] p-[0.875rem]"
          style={{
            background:
              "linear-gradient(145deg, rgba(14,21,86,0.95), rgba(4,12,65,0.96))",
            boxShadow:
              "inset 0 0 0.5625rem rgba(111,63,255,0.38), 0 0 0.375rem rgba(126,40,255,0.35)",
          }}
        >
          <div className="mb-[0.6875rem] flex items-center gap-[0.5rem]">
            <div className="flex items-center gap-[0.375rem] text-[1rem] text-white">
              <img
                src="/static/staking/1.webp"
                alt=""
                className="h-[1rem] w-[1rem] object-contain"
              />
              <span>{tt('活期質押')}</span>
            </div>
          </div>

          {/* 質押數量輸入 */}
          <div
            className="rounded-[0.5rem] border border-[rgba(176,150,255,0.8)] px-[0.625rem] pb-[0.625rem] pt-[0.8125rem]"
            style={innerBoxStyle}
          >
            <div className="mb-[0.5625rem] flex items-center justify-between gap-[0.5rem] text-[0.7813rem] text-[#b8bfd5]">
              <span>{tt('質押數量')}</span>
              <span className="text-[#bd5cff]">{tt('餘額：{balance} KTB', { balance: balanceText })}</span>
            </div>
            <div className="flex h-[2.1875rem] items-center justify-between rounded-[0.375rem] border border-[rgba(150,134,255,0.8)] pl-[0.5625rem] pr-[0.1875rem]">
              <input
                type="number"
                value={amount}
                onChange={(event) => {
                  clearMessages();
                  setAmount(event.target.value);
                }}
                placeholder="0"
                className="min-w-0 flex-1 bg-transparent text-[1rem] text-white placeholder-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <button
                type="button"
                onClick={handleMax}
                className="rounded-[0.3125rem] bg-[#b64dff] px-[0.8125rem] py-[0.4375rem] text-[0.8125rem] text-white"
              >
                {tt('MAX')}
              </button>
            </div>
          </div>

          {/* 收益預估 */}
          <div
            className="mt-[0.625rem] rounded-[0.5rem] border border-[rgba(176,150,255,0.8)] px-[0.625rem] py-[0.6875rem]"
            style={innerBoxStyle}
          >
            <div className="flex min-h-[1.8125rem] items-center justify-between text-[0.7813rem] text-[#b8bfd5]">
              <span>{tt('預計每 6 小時收益')}</span>
              <span className="text-white">
                {per6hReward != null ? `${formatToken(per6hReward, 6)} KTB` : "--"}
              </span>
            </div>
            <div className="flex min-h-[1.8125rem] items-center justify-between text-[0.7813rem] text-[#b8bfd5]">
              <span>{tt('日化參考收益率')}</span>
              <span className="text-white">
                {dailyRatePercent != null ? `${dailyRatePercent.toFixed(4)}%` : "--"}
              </span>
            </div>
          </div>

          {/* 冷卻期提示 */}
          <div
            className="mt-[0.625rem] rounded-[0.5rem] border border-[rgba(176,150,255,0.8)] px-[0.5rem] py-[0.5625rem] text-center text-[0.6875rem] leading-[1.5] text-[#b8bfd5]"
            style={innerBoxStyle}
          >
            {tt('ⓘ 冷卻期 24 小時，每 6 小時爆塊一次，24 小時後可贖回')}
          </div>

          {errorMessage ? (
            <div className="mt-[0.625rem] text-center text-[0.75rem] leading-[1.5] text-[#ff6b81]">{tt(errorMessage)}</div>
          ) : null}
          {successMessage ? (
            <div className="mt-[0.625rem] text-center text-[0.75rem] leading-[1.5] text-[#59e866]">{tt(successMessage)}</div>
          ) : null}

          {/* 確認質押 */}
          <button
            type="button"
            disabled={pending}
            onClick={handleSubmit}
            className={`mt-[1.125rem] flex h-[2.8125rem] w-full items-center justify-center rounded-[1.875rem] text-[1rem] font-semibold text-white ${pending ? "opacity-60" : ""}`}
            style={{
              background: "linear-gradient(90deg, #5756d5, #b02cff)",
            }}
          >
            {pending ? tt('處理中…') : tt('確認質押')}
          </button>
        </section>

        {/* 活期質押訂單 */}
        <section
          className="mt-[0.9375rem] rounded-[0.625rem] border border-[rgba(226,218,255,0.9)] p-[0.875rem] pb-[0.9375rem]"
          style={{
            background:
              "linear-gradient(145deg, rgba(14,21,86,0.95), rgba(4,12,65,0.96))",
            boxShadow:
              "inset 0 0 0.5625rem rgba(111,63,255,0.38), 0 0 0.375rem rgba(126,40,255,0.35)",
          }}
        >
          <div className="mb-[0.6875rem] flex items-center justify-between gap-[0.5rem]">
            <div className="flex items-center gap-[0.375rem] text-[1rem] text-white">
              <img
                src="/static/staking/2.webp"
                alt=""
                className="h-[1rem] w-[1rem] object-contain"
              />
              <span>{tt('活期質押訂單')}</span>
            </div>
            <button
              type="button"
              onClick={() => router.push('/turbine')}
              title={tt('前往渦輪頁領取收益')}
              className="flex min-h-[1.4375rem] min-w-[4.0625rem] shrink-0 items-center justify-center rounded-[1.25rem] px-[0.5rem] text-[0.7188rem] text-white"
              style={{
                background: "linear-gradient(90deg, #6253d9, #a326ff)",
              }}
            >
              {tt('一鍵領取')}
            </button>
          </div>

          <StakeOrderList
            orders={flexibleOrders}
            emptyText={tt('暫無質押訂單')}
            pending={pending}
            redeemingId={redeemingId}
            onRedeem={(order) => void redeemOrder(order)}
            boxStyle={{
              border: "1px solid rgba(176,150,255,0.8)",
              background: "rgba(5,15,70,0.7)",
              boxShadow: "inset 0 0 0.375rem rgba(93,73,255,0.22)",
            }}
          />
        </section>
      </div>
    </div>
  );
}

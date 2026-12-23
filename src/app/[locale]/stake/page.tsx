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
  boxShadow: "inset 0 0 6px rgba(93,73,255,0.22)",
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
      className="mx-auto min-h-screen w-full max-w-[430px] pb-[15px] text-white"
      style={{
        background: "#08064d url('/static/team/0.webp') center top / cover no-repeat",
      }}
    >
      <div className="px-[15px] pt-[15px]">
        {/* 全網質押匯總 */}
        <section
          className="rounded-[10px] border border-[rgba(226,218,255,0.9)] px-[15px] py-[11px]"
          style={{
            background:
              "linear-gradient(145deg, rgba(14,21,86,0.95), rgba(4,12,65,0.96))",
            boxShadow:
              "inset 0 0 9px rgba(111,63,255,0.38), 0 0 6px rgba(126,40,255,0.35)",
          }}
        >
          <div className="flex min-h-[31px] items-center justify-between">
            <span className="max-w-[65%] text-[13px] leading-[1.35] text-[#b8bfd5]">
              {tt('全網總質押 KTB')}
            </span>
            <span className="text-[18px] font-semibold text-[#f4f2ff]">
              {loading && !info ? "--" : formatTotal(totalStaking, 2)}
            </span>
          </div>
          <div className="flex min-h-[31px] items-center justify-between">
            <span className="max-w-[65%] text-[13px] leading-[1.35] text-[#b8bfd5]">
              {tt('全網參與質押人數')}
            </span>
            <span className="text-[18px] font-semibold text-[#f4f2ff]">
              {info ? (info.activeUsers ?? 0) : "--"}
            </span>
          </div>
          <div className="flex min-h-[31px] items-center justify-between">
            <span className="max-w-[65%] text-[13px] leading-[1.35] text-[#b8bfd5]">
              {tt('總質押 KTB 價值')}
            </span>
            <span className="text-[18px] font-semibold text-[#f4f2ff]">
              {totalValue != null ? `$ ${formatTotal(totalValue, 2)}` : "--"}
            </span>
          </div>
        </section>

        {/* 當前個人質押 */}
        <section
          className="mt-[15px] flex h-[53px] items-center justify-between rounded-[10px] border border-[rgba(226,218,255,0.9)] px-[15px]"
          style={{
            background:
              "linear-gradient(145deg, rgba(14,21,86,0.95), rgba(4,12,65,0.96))",
            boxShadow:
              "inset 0 0 9px rgba(111,63,255,0.38), 0 0 6px rgba(126,40,255,0.35)",
          }}
        >
          <span className="max-w-[65%] text-[13px] leading-[1.35] text-[#b8bfd5]">
            {tt('當前個人質押 KTB')}
          </span>
          <span className="text-[19px] font-semibold text-[#bd5cff]">
            {userStake ? formatTotal(activeStaked, 2) : "0.00"}
          </span>
        </section>

        {/* 活期質押操作面板 */}
        <section
          className="mt-[15px] rounded-[10px] border border-[rgba(226,218,255,0.9)] p-[14px]"
          style={{
            background:
              "linear-gradient(145deg, rgba(14,21,86,0.95), rgba(4,12,65,0.96))",
            boxShadow:
              "inset 0 0 9px rgba(111,63,255,0.38), 0 0 6px rgba(126,40,255,0.35)",
          }}
        >
          <div className="mb-[11px] flex items-center gap-[8px]">
            <div className="flex items-center gap-[6px] text-[16px] text-white">
              <img
                src="/static/staking/1.webp"
                alt=""
                className="h-[16px] w-[16px] object-contain"
              />
              <span>{tt('活期質押')}</span>
            </div>
          </div>

          {/* 質押數量輸入 */}
          <div
            className="rounded-[8px] border border-[rgba(176,150,255,0.8)] px-[10px] pb-[10px] pt-[13px]"
            style={innerBoxStyle}
          >
            <div className="mb-[9px] flex items-center justify-between gap-[8px] text-[12.5px] text-[#b8bfd5]">
              <span>{tt('質押數量')}</span>
              <span className="text-[#bd5cff]">{tt('餘額：{balance} KTB', { balance: balanceText })}</span>
            </div>
            <div className="flex h-[35px] items-center justify-between rounded-[6px] border border-[rgba(150,134,255,0.8)] pl-[9px] pr-[3px]">
              <input
                type="number"
                value={amount}
                onChange={(event) => {
                  clearMessages();
                  setAmount(event.target.value);
                }}
                placeholder="0"
                className="min-w-0 flex-1 bg-transparent text-[16px] text-white placeholder-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              <button
                type="button"
                onClick={handleMax}
                className="rounded-[5px] bg-[#b64dff] px-[13px] py-[7px] text-[13px] text-white"
              >
                {tt('MAX')}
              </button>
            </div>
          </div>

          {/* 收益預估 */}
          <div
            className="mt-[10px] rounded-[8px] border border-[rgba(176,150,255,0.8)] px-[10px] py-[11px]"
            style={innerBoxStyle}
          >
            <div className="flex min-h-[29px] items-center justify-between text-[12.5px] text-[#b8bfd5]">
              <span>{tt('預計每 6 小時收益')}</span>
              <span className="text-white">
                {per6hReward != null ? `${formatToken(per6hReward, 6)} KTB` : "--"}
              </span>
            </div>
            <div className="flex min-h-[29px] items-center justify-between text-[12.5px] text-[#b8bfd5]">
              <span>{tt('日化參考收益率')}</span>
              <span className="text-white">
                {dailyRatePercent != null ? `${dailyRatePercent.toFixed(4)}%` : "--"}
              </span>
            </div>
          </div>

          {/* 冷卻期提示 */}
          <div
            className="mt-[10px] rounded-[8px] border border-[rgba(176,150,255,0.8)] px-[8px] py-[9px] text-center text-[11px] leading-[1.5] text-[#b8bfd5]"
            style={innerBoxStyle}
          >
            {tt('ⓘ 冷卻期 24 小時，每 6 小時爆塊一次，24 小時後可贖回')}
          </div>

          {errorMessage ? (
            <div className="mt-[10px] text-center text-[12px] leading-[1.5] text-[#ff6b81]">{tt(errorMessage)}</div>
          ) : null}
          {successMessage ? (
            <div className="mt-[10px] text-center text-[12px] leading-[1.5] text-[#59e866]">{tt(successMessage)}</div>
          ) : null}

          {/* 確認質押 */}
          <button
            type="button"
            disabled={pending}
            onClick={handleSubmit}
            className={`mt-[18px] flex h-[45px] w-full items-center justify-center rounded-[30px] text-[16px] font-semibold text-white ${pending ? "opacity-60" : ""}`}
            style={{
              background: "linear-gradient(90deg, #5756d5, #b02cff)",
            }}
          >
            {pending ? tt('處理中…') : tt('確認質押')}
          </button>
        </section>

        {/* 活期質押訂單 */}
        <section
          className="mt-[15px] rounded-[10px] border border-[rgba(226,218,255,0.9)] p-[14px] pb-[15px]"
          style={{
            background:
              "linear-gradient(145deg, rgba(14,21,86,0.95), rgba(4,12,65,0.96))",
            boxShadow:
              "inset 0 0 9px rgba(111,63,255,0.38), 0 0 6px rgba(126,40,255,0.35)",
          }}
        >
          <div className="mb-[11px] flex items-center justify-between gap-[8px]">
            <div className="flex items-center gap-[6px] text-[16px] text-white">
              <img
                src="/static/staking/2.webp"
                alt=""
                className="h-[16px] w-[16px] object-contain"
              />
              <span>{tt('活期質押訂單')}</span>
            </div>
            <button
              type="button"
              onClick={() => router.push('/turbine')}
              title={tt('前往渦輪頁領取收益')}
              className="flex min-h-[23px] min-w-[65px] shrink-0 items-center justify-center rounded-[20px] px-[8px] text-[11.5px] text-white"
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
              boxShadow: "inset 0 0 6px rgba(93,73,255,0.22)",
            }}
          />
        </section>
      </div>
    </div>
  );
}

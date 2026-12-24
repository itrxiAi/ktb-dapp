"use client";

import { useUiText } from "@/utils/use-ui-text";
import { formatToken } from "@/utils/stake-client";
import { useSwap } from "./use-swap";
import ComingSoonOverlay from "@/components/ui/coming-soon";

const titleIcon =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAYAAAByDd+UAAAE50lEQVR4AbSVfWjVZRTHz/ndmd5/MoReMJQMStPSMjORNGVpU0PNl6tE/xjkH4mTwIRm5UqNUjOm0/AlM4vUSbrKdCyVxmANWza1xow58YUtsiCJ3Nt9zrfzPPc+v/3u7uYK8geH87yc7/k85/zeArqJ19n3MOhMEWbVbsSbNRvkcM16qfnfgfVbMfRssXx9ZrP8Jjm4ZASlam9AaIYYavrXwKbPMOzyPiy+/KnZdHEP9l34GPsad6Go4UO8eH477veNGvYSn2PhAhG6ogByJkQ6JwP80CuwaT+ebtovlQioDgbbDHipAAtEsEAT5Ovpt3cQ6uu2yrc/FyPXgh/M59P9b+XxCjmo5mDWBxL03NJrJRjQXCJfEKFMg58wSlIfit3YUKqCJLHOn1T4sdNFOFDzDvoPWcSt5wdzwhj6Uvecro3oVLcV/lqCIS1M1QDN9MHew0OsT7fK71mvB5vHOVSlD8rdiQSbeA4/B2HtDjdNXMnNWcDmEtwOpmN62vtsArGJo9YNxMVF1hU6vK0d3/xYiNtXvcJ/J5Mdi/Q2fG/bnQXUxT1icG8IiiTqmjhj3vVQhh64HsMOzUcTC285ycQr7DgDqK3UFiIvI1EEiMg4PJAHRfYicfMqCzHJgiYU8i/WZwCWhlZ6WEREfi0CadH9VruuvnM/ArV71vShKbAgbyHwgr5nAMbaoAzzFVifStiiD+xsED+rcQ6qvhNq4yKWNMgtX4GBWcAYU64TRoJdRSmIT9hC4NkP53P5qGVcxuA5qmlzcV6XGU/agQBkJmcBJUkjnLCLQBOGMFvZQ/lc7sWjl/NRMQ7aGonz8aGHiQ33mrClepIBNxC1SLoyL/R+XAEf0b25RqjN6j60t+plxB8v4D8mrGL9P/I0raBSY1KvTBqg82iVAuHjxpjc+TuDRGI7X+sK8nNtaWy0JgzFWmnC9KeTFa+3u3s6eQ2X5b4dTCTiezTpYgiK1e8XYTVsUv9CrI0HzdnGTyV29gnfN+rhCkToUbUQaMcKvVMkZ/XRFa1DvW7Ku3wpbwPvmP5+bOmMIl44czMvnL0ltmzOB/zRrF3c5ON684EAA/XEh9XeEv0joIMHT1od3DF5bfDMtHX9zvWW4L/u/wMAAP//NcJIjQAAAAZJREFUAwC4YrA46TAEcwAAAABJRU5ErkJggg==";

const frameStyle = {
  backgroundImage: "url('/static/change/0.webp')",
  backgroundSize: "100% 100%",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "center",
};

const cardFrameStyle = {
  backgroundImage: "url('/static/change/1.webp')",
  backgroundSize: "100% 100%",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "center",
};

const inputFrameStyle = {
  backgroundImage: "url('/static/change/3.webp')",
  backgroundSize: "100% 100%",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "center",
};

const infoFrameStyle = {
  backgroundImage: "url('/static/change/2.webp')",
  backgroundSize: "100% 100%",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "center",
};

function SwapDirectionIcon() {
  return (
    <img
      src="/assets/icon_2-v95RXl5M.png"
      alt=""
      draggable={false}
      className="h-9 w-9"
    />
  );
}

function CurrencyPill({ symbol }: { symbol: string }) {
  return (
    <div className="flex h-[2.125rem] shrink-0 items-center justify-center rounded-[0.3125rem] bg-[#b464fe] px-3 text-[0.8125rem] font-bold leading-none text-white">
      {symbol}
    </div>
  );
}

function SwapAssetCard({
  label,
  symbol,
  readOnly = false,
  amount,
  displayValue,
  balance,
  onAmountChange,
  onMax,
}: {
  label: string;
  symbol: string;
  readOnly?: boolean;
  amount?: string;
  displayValue?: string;
  balance: number | null;
  onAmountChange?: (value: string) => void;
  onMax?: () => void;
}) {
  const tt = useUiText();

  return (
    <section
      className="flex flex-col rounded-[0.625rem] px-[0.5625rem] pb-[1.0625rem] pt-[0.875rem] text-[#b8bdc5]"
      style={cardFrameStyle}
    >
      <div className="flex flex-1 items-center justify-between">
        <div className="text-[0.875rem] leading-[1.3125rem] text-[#b8bdc5]">{tt(label)}</div>
        <div className="flex flex-1 items-center justify-end gap-[0.375rem] text-[0.8125rem] leading-[1.3125rem] text-[#b464fe]">
          <span>{tt("餘額：{balance}", { balance: balance != null ? formatToken(balance, 4) : "--" })}</span>
          {!readOnly && onMax ? (
            <button
              type="button"
              onClick={onMax}
              className="rounded-[0.25rem] bg-[#b464fe]/25 px-[0.375rem] py-[0.0625rem] text-[0.6875rem] font-bold leading-[1rem] text-[#d9a5ff]"
            >
              MAX
            </button>
          ) : null}
        </div>
      </div>

      <div
        className="mt-[0.5938rem] flex items-center rounded-[0.625rem] px-[0.5625rem] py-[0.2188rem]"
        style={inputFrameStyle}
      >
        {readOnly ? (
          <div className="h-[1.8125rem] flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[1.3125rem] font-bold leading-[1.8125rem] text-white">
            {displayValue ?? "0.0"}
          </div>
        ) : (
          <input
            aria-label={tt(label)}
            inputMode="decimal"
            placeholder="0.0"
            value={amount ?? ""}
            onChange={(event) => onAmountChange?.(event.target.value)}
            className="h-[1.8125rem] min-w-0 flex-1 border-none bg-transparent p-0 text-[1.3125rem] font-bold leading-[1.8125rem] text-white outline-none placeholder:text-white/60"
          />
        )}
        <CurrencyPill symbol={symbol} />
      </div>
    </section>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const tt = useUiText();

  return (
    <>
      <div className="flex flex-1 items-center justify-between pb-[0.4375rem] pt-[0.4688rem] text-[0.875rem] leading-[1.3125rem]">
        <div className="min-w-0 flex-1 whitespace-nowrap text-left text-[#b8bdc5]">{tt(label)}</div>
        <div className="min-w-0 flex-1 whitespace-nowrap text-right text-white">{value}</div>
      </div>
      <div className="h-px w-full bg-[#190c6b]" />
    </>
  );
}

export default function SwapPage() {
  const tt = useUiText();
  const swap = useSwap();

  const payBalance = swap.inputBalance;
  const receiveBalance = swap.direction === "buy" ? swap.ktbBalance : swap.usdtBalance;

  const quoteDisplay =
    swap.quoteOutNumber != null && Number.isFinite(swap.quoteOutNumber)
      ? formatToken(swap.quoteOutNumber, 4)
      : swap.amountValid
        ? "--"
        : "0.0";

  const rateText =
    swap.rateKtbPerUsdt != null
      ? tt("1 USDT ≈ {rate} KTB", { rate: formatToken(swap.rateKtbPerUsdt, 4) })
      : "--";

  const minOutText =
    swap.minOutNumber != null ? `${formatToken(swap.minOutNumber, 4)} ${swap.outputSymbol}` : "--";
  const expectedOutText =
    swap.quoteOutNumber != null ? `${formatToken(swap.quoteOutNumber, 4)} ${swap.outputSymbol}` : "--";

  const submitDisabled = swap.pending || swap.vaultInsufficient;

  return (
    <div
      className="min-h-screen bg-[#040016] bg-cover bg-fixed bg-center px-[0.9375rem] text-[#b8bdc5]"
      style={{ backgroundImage: "url('/static/team/0.webp')" }}
    >
        <ComingSoonOverlay />
      <div className="relative mx-auto w-full max-w-[26.875rem]">
        <section
          className="rounded-[0.625rem] px-[0.9375rem] pb-[1.875rem] pt-[0.9375rem] text-[#b8bdc5]"
          style={frameStyle}
        >
          <div className="flex items-center gap-[0.375rem]">
            <img src={titleIcon} alt="" className="h-[0.875rem] w-[0.875rem]" draggable={false} />
            <h1 className="text-[1rem] font-normal leading-[1.25rem] text-white">{tt("代幣閃兌")}</h1>
          </div>

          <div className="mt-[0.5938rem]">
            <SwapAssetCard
              label="支付"
              symbol={swap.inputSymbol}
              amount={swap.amount}
              balance={payBalance}
              onAmountChange={swap.updateAmount}
              onMax={swap.fillMax}
            />
          </div>

          <div className="mt-[0.4063rem] flex justify-center">
            <button
              type="button"
              aria-label={tt("切換兌換方向")}
              onClick={swap.flipDirection}
              className="flex items-center justify-center rounded-full transition-transform active:scale-90"
            >
              <SwapDirectionIcon />
            </button>
          </div>

          <div className="mt-[0.75rem]">
            <SwapAssetCard
              label="獲得"
              symbol={swap.outputSymbol}
              readOnly
              displayValue={quoteDisplay}
              balance={receiveBalance}
            />
          </div>

          <section
            className="mt-[0.75rem] flex flex-col rounded-[0.625rem] px-[0.8125rem] pb-[0.9375rem] pt-[0.8125rem] text-[#b8bdc5]"
            style={infoFrameStyle}
          >
            <InfoRow label="匯率" value={rateText} />
            <InfoRow label="買稅" value="0%" />
            <InfoRow label="賣稅" value={`${swap.sellTaxPercent}%`} />
            <InfoRow label="手續費" value="0%" />
            {swap.direction === "sell" ? (
              <InfoRow label="最少獲得" value={minOutText} />
            ) : (
              <InfoRow label="預計獲得" value={expectedOutText} />
            )}
          </section>

          {swap.direction === "sell" ? (
            <div className="mt-[0.625rem] text-center text-[0.75rem] leading-[1.5] text-[#9f8ff5]">
              {tt("賣出後您將同時收到等額真 USDT 兌付")}
            </div>
          ) : (
            <div className="mt-[0.625rem] text-center text-[0.75rem] leading-[1.5] text-[#9f8ff5]">
              {tt("買入採用後台 OTC 成交，按池子實時匯率全額交割，無滑點")}
            </div>
          )}

          {swap.vaultInsufficient ? (
            <div className="mt-[0.625rem] text-center text-[0.75rem] leading-[1.5] text-[#ffb54d]">
              {tt("金庫可兌付 USDT 不足，當前無法完成賣出，請減少數量或稍後再試")}
            </div>
          ) : null}
          {swap.inputExceedsBalance ? (
            <div className="mt-[0.625rem] text-center text-[0.75rem] leading-[1.5] text-[#ff6b81]">
              {tt("輸入數量超出錢包餘額")}
            </div>
          ) : null}
          {swap.errorMessage ? (
            <div className="mt-[0.625rem] text-center text-[0.75rem] leading-[1.5] text-[#ff6b81]">{tt(swap.errorMessage)}</div>
          ) : null}
          {swap.successMessage ? (
            <div className="mt-[0.625rem] text-center text-[0.75rem] leading-[1.5] text-[#59e866]">{tt(swap.successMessage)}</div>
          ) : null}

          <button
            type="button"
            disabled={submitDisabled}
            onClick={() => void swap.execute()}
            className={`mt-[1.25rem] flex h-[2.8125rem] w-full items-center justify-center rounded-[1.4063rem] text-[1rem] font-bold leading-none text-white ${
              submitDisabled ? "opacity-[0.45]" : ""
            }`}
            style={{
              background:
                "linear-gradient(87deg, rgb(88, 84, 205) 0%, rgb(187, 62, 249) 50.71%, rgb(137, 48, 253) 100%)",
              boxShadow: "rgba(8, 0, 255, 0.3) 0rem 0.2813rem 0.6875rem 0.0313rem",
            }}
          >
            {swap.pending ? tt("處理中…") : tt("確認閃兌")}
          </button>
        </section>
      </div>
    </div>
  );
}

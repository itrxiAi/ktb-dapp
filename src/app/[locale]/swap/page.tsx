const titleIcon =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAYAAAByDd+UAAAE50lEQVR4AbSVfWjVZRTHz/ndmd5/MoReMJQMStPSMjORNGVpU0PNl6tE/xjkH4mTwIRm5UqNUjOm0/AlM4vUSbrKdCyVxmANWza1xow58YUtsiCJ3Nt9zrfzPPc+v/3u7uYK8geH87yc7/k85/zeArqJ19n3MOhMEWbVbsSbNRvkcM16qfnfgfVbMfRssXx9ZrP8Jjm4ZASlam9AaIYYavrXwKbPMOzyPiy+/KnZdHEP9l34GPsad6Go4UO8eH477veNGvYSn2PhAhG6ogByJkQ6JwP80CuwaT+ebtovlQioDgbbDHipAAtEsEAT5Ovpt3cQ6uu2yrc/FyPXgh/M59P9b+XxCjmo5mDWBxL03NJrJRjQXCJfEKFMg58wSlIfit3YUKqCJLHOn1T4sdNFOFDzDvoPWcSt5wdzwhj6Uvecro3oVLcV/lqCIS1M1QDN9MHew0OsT7fK71mvB5vHOVSlD8rdiQSbeA4/B2HtDjdNXMnNWcDmEtwOpmN62vtsArGJo9YNxMVF1hU6vK0d3/xYiNtGvcJ/J5Mdi/Q2fG/bnQXUxT1icG8IiiTqmjhj3vVQhh64HsMOzUcTC285ycQr7DgDqK3UFiIvI1EEiMg4PJAHRfYicfMqCzHJgiYU8i/WZwCThlZ6WEREfi0CadH9VruuvnM/ArV71vShKbAgbyHwgr5nAMbaoAzzFVifStiiD+xsED+rcQ6qvhNq4yKWNMgtX4GBWcAYU64TRoJdRSmIT9hC4NkP53P5qGVcxuA5qmlzcV6XGU/agQBkJmcBJUkjnLCLQBOGMFvZQ/lc7sWjl/NRMQ7aGonz8aGHiQ33mrClepIBNxC1SLoyL/R+XAEf0b25RqjN6jVPCJJ01cZIdks12Ki54FCUFuicqZ3YQ7p6fTDIJbfdSWvCua4RBTGv6azQ0FUH7EagCfsZwqHqdZjqhd5XFGI6BJ/rofpGIS6XwqxPGrnq40OgAdX1JLAitTjrr6Z6dSdU37E8SeKg6vrpvutOdx4IfsoCJtvpBMDoTuDWUpXHtdLSilWYWvka8ozBIYD6uv10NRlj1ei3F1rMiSzgiCXcoAm+CwUarCcnayqicF0ozkCpYRzStYzKtK0u3mqcpQ5RMXcLX8wC2gUYXgsPSgVHQeFYTxwPYT7e+4gOwlodr7G5vbl7WFsM98ceuYyP6ONtTx4m18SZY5/Y+wggK1Zk7/xtfNzDrHdATmJ97SY8YhcAXqztaMwQ++TW3xCgP+T0PoTq/2oPlticUXNA3RyrX5rdVRsRH7Ocf9dP1hQFNig4dU/SSXTNVavxzvt56O2BrAnVtQpPWbSb/4zC7Dg4tRkD9Z7cpQ/MyJx2fIJCBI+9yo0x5nFa7Vc9JreHsMnT5u59au2AftjHP7+Tr1hAVwvMdTMmUsnc6j60t+plxB8v4D8mrGL9P/I0raBSY1KvTBqg82iVAuHjxpjc+TuDRGI7X+sK8nNtaWy0JgzFWmnC9KeTFa+3u3s6eQ2X5b4dTCTiezTpYgiK1e8XYTVsUv9CrI0HzdnGTyV29gnfN+rhCkToUbUQaMcKvVMkZ/XRFa1DvW7Ku3wpbwPvmP5+bOmMIl44czMvnL0ltmzOB/zRrF3c5ON684EAA/XEh9XeEv0joIMHT1od3DF5bfDMtHX9zvWW4L/u/wMAAP//NcJIjQAAAAZJREFUAwC4YrA46TAEcwAAAABJRU5ErkJggg==";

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
    <button
      type="button"
      className="flex h-[34px] shrink-0 items-center justify-center rounded-[5px] bg-[#b464fe] px-3 text-[13px] font-bold leading-none text-white"
    >
      {symbol}
    </button>
  );
}

function SwapAssetCard({
  label,
  symbol,
  readOnly = false,
}: {
  label: string;
  symbol: string;
  readOnly?: boolean;
}) {
  return (
    <section
      className="flex flex-col rounded-[10px] px-[9px] pb-[17px] pt-[14px] text-[#b8bdc5]"
      style={cardFrameStyle}
    >
      <div className="flex flex-1 items-center justify-between">
        <div className="text-[14px] leading-[21px] text-[#b8bdc5]">{label}</div>
        <div className="flex-1 text-right text-[13px] leading-[21px] text-[#b464fe]">餘額：0.00</div>
      </div>

      <div
        className="mt-[9.5px] flex items-center rounded-[10px] px-[9px] py-[3.5px]"
        style={inputFrameStyle}
      >
        {readOnly ? (
          <div className="h-[29px] flex-1 text-[21px] font-bold leading-[29px] text-white">0.0</div>
        ) : (
          <input
            aria-label={`${label}數量`}
            inputMode="decimal"
            placeholder="0.0"
            className="h-[29px] min-w-0 flex-1 border-none bg-transparent p-0 text-[21px] font-bold leading-[29px] text-white outline-none placeholder:text-white/60"
          />
        )}
        <CurrencyPill symbol={symbol} />
      </div>
    </section>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <div className="flex flex-1 items-center justify-between pb-[7px] pt-[7.5px] text-[14px] leading-[21px]">
        <div className="min-w-0 flex-1 whitespace-nowrap text-left text-[#b8bdc5]">{label}</div>
        <div className="min-w-0 flex-1 whitespace-nowrap text-right text-white">{value}</div>
      </div>
      <div className="h-px w-full bg-[#190c6b]" />
    </>
  );
}

export default function SwapPage() {
  return (
    <div
      className="min-h-screen bg-[#040016] bg-cover bg-fixed bg-center px-[15px] text-[#b8bdc5]"
      style={{ backgroundImage: "url('/static/team/0.webp')" }}
    >
      <div className="relative mx-auto w-full max-w-[430px]">
        <section
          className="rounded-[10px] px-[15px] pb-[30px] pt-[15px] text-[#b8bdc5]"
          style={frameStyle}
        >
          <div className="flex items-center gap-[6px]">
            <img src={titleIcon} alt="" className="h-[14px] w-[14px]" draggable={false} />
            <h1 className="text-[16px] font-normal leading-[20px] text-white">代幣閃兌</h1>
          </div>

          <div className="mt-[9.5px]">
            <SwapAssetCard label="支付" symbol="USDT" />
          </div>

          <div className="mt-[6.5px] flex justify-center">
            <SwapDirectionIcon />
          </div>

          <div className="mt-[12px]">
            <SwapAssetCard label="獲得" symbol="KTB" readOnly />
          </div>

          <section
            className="mt-[12px] flex flex-col rounded-[10px] px-[13px] pb-[15px] pt-[13px] text-[#b8bdc5]"
            style={infoFrameStyle}
          >
            <InfoRow label="匯率" value="1 USDT≈1066.55 KTB" />
            <InfoRow label="買稅" value="0%" />
            <InfoRow label="賣稅" value="6%" />
            <InfoRow label="手續費" value="0%" />
          </section>

          <button
            type="button"
            className="mt-[20px] flex h-[45px] w-full items-center justify-center rounded-[22.5px] text-[16px] font-bold leading-none text-white"
            style={{
              background:
                "linear-gradient(87deg, rgb(88, 84, 205) 0%, rgb(187, 62, 249) 50.71%, rgb(137, 48, 253) 100%)",
              boxShadow: "rgba(8, 0, 255, 0.3) 0px 4.5px 11px 0.5px",
            }}
          >
            確認閃兌
          </button>
        </section>
      </div>
    </div>
  );
}

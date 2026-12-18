const stats = [
  { label: "底池總量", value: "1,280,000 KTB" },
  { label: "當前KTB價格", value: "0.0842 USDT" },
  { label: "我的餘額", value: "25,680 KTB" },
  { label: "幣值估算", value: "2,162.26 USDT" },
];

const panelClass =
  "box-border rounded-[10px] border border-[rgba(216,203,252,0.95)] bg-[linear-gradient(145deg,rgba(23,15,104,0.88),rgba(5,10,73,0.94))] shadow-[inset_0_0_10px_rgba(128,80,255,0.65),inset_0_0_3px_rgba(190,185,255,0.5),0_0_7px_rgba(130,100,255,0.55),0_0_16px_rgba(110,90,255,0.22)]";

function ChartIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="dashboard-chart-icon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4c8ff" />
          <stop offset="0.52" stopColor="#c78bff" />
          <stop offset="1" stopColor="#8237ef" />
        </linearGradient>
      </defs>
      <rect width="28" height="28" rx="5" fill="url(#dashboard-chart-icon)" />
      <path d="M7 13.5h5l3-3 3 2 4-5" fill="none" stroke="#17102f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 7h4v4" fill="none" stroke="#17102f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 20v-5M14 20v-7M20 20v-9" stroke="#17102f" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M18.5 10.5l2-2.5" stroke="#2455df" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function TransactionsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 29 28" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id="dashboard-transactions-icon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4c8ff" />
          <stop offset="0.52" stopColor="#c78bff" />
          <stop offset="1" stopColor="#8237ef" />
        </linearGradient>
      </defs>
      <path d="M1.5 1.5h22v25l-3.2-2.4-3 2.4-3-2.4-3 2.4-3-2.4-3 2.4-2.8-2.2z" fill="url(#dashboard-transactions-icon)" />
      <path d="M7.5 9h13M7.5 14h13" stroke="#17102f" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg width="9" height="6" viewBox="0 0 9 6" aria-hidden="true" className="shrink-0">
      <path d="M1.3 1.2l3.2 3.2 3.2-3.2" fill="none" stroke="#b8bdcf" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-[6px] text-[16px] font-semibold leading-normal text-white">
      {icon}
      <span>{children}</span>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <div
      className="min-h-screen bg-[#08064d] px-[15px] pb-[15px] text-white"
      style={{
        backgroundImage: "linear-gradient(145deg, rgba(30, 0, 92, 0.18), rgba(0, 5, 63, 0.42))",
        backgroundPosition: "center top",
        backgroundRepeat: "no-repeat",
        backgroundSize: "cover",
      }}
    >
      <section className="grid grid-cols-2 gap-x-[11px] gap-y-[15px]">
        {stats.map((item) => (
          <div
            key={item.label}
            className={`${panelClass} flex h-[85px] flex-col items-center justify-center overflow-hidden whitespace-nowrap px-[6px]`}
          >
            <div className="mb-[9px] text-[13px] leading-normal text-[#b8bdcf]">{item.label}</div>
            <div className="max-w-full overflow-hidden text-ellipsis text-[15px] leading-[1.2] text-[#18e9ed]">
              {item.value}
            </div>
          </div>
        ))}
      </section>

      <section className={`${panelClass} mt-[15px] px-[13px] pb-[15px] pt-[14px]`}>
        <SectionTitle icon={<ChartIcon />}>價格走勢</SectionTitle>

        <div className="mt-[15px] flex h-[180px]">
          <div className="flex h-[135px] w-[66px] flex-col justify-between text-[11px] font-semibold leading-normal text-[#aeb1c9]">
            <span>--</span>
            <span>--</span>
            <span>--</span>
            <span>--</span>
          </div>

          <div className="relative mt-[5px] h-[135px] flex-1 border-b border-b-[rgba(110,111,170,0.25)]">
            <div className="absolute left-0 right-0 top-0 h-px bg-[rgba(148,145,192,0.2)]" />
            <div className="absolute left-0 right-0 top-1/4 h-px bg-[rgba(148,145,192,0.2)]" />
            <div className="absolute left-0 right-0 top-[55%] h-px bg-[rgba(148,145,192,0.2)]" />
            <div className="absolute left-0 right-0 top-[80%] h-px bg-[rgba(148,145,192,0.2)]" />

            <div className="absolute inset-0 flex items-center justify-center text-[12px] leading-normal text-[#aeb1c9]">
              暫無數據
            </div>

            <div className="absolute left-0 right-0 top-[calc(100%+9px)] flex justify-around whitespace-nowrap text-[12px] font-semibold leading-normal text-[#aeb1c9]">
              <span>--</span>
              <span>--</span>
              <span>--</span>
              <span>--</span>
            </div>
          </div>
        </div>
      </section>

      <section className={`${panelClass} mt-[15px] px-[14px] pb-[15px] pt-[11px]`}>
        <div className="mb-[10px] flex items-center justify-between">
          <SectionTitle icon={<TransactionsIcon />}>資金流水</SectionTitle>
          <button
            type="button"
            className="flex items-center gap-[5px] rounded-[20px] border-[0.5px] border-[rgba(205,190,255,0.75)] bg-transparent px-[9px] py-[3px] text-[12px] leading-normal text-[#b8bdcf]"
          >
            類型
            <ChevronDownIcon />
          </button>
        </div>

        <div className="pb-[10px] pt-[20px] text-center text-[12px] leading-normal text-[#aeb1c9]">暫無資金流水</div>
      </section>
    </div>
  );
}

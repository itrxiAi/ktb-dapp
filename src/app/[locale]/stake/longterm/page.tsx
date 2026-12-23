'use client'

import { useMemo, useState } from 'react'
import { useRouter } from '@/i18n/navigation'
import { useStakeActions, useStakeData } from '@/utils/use-stake'
import {
  floorToDecimals,
  formatToken,
  formatTotal,
  toNum,
  type StakeRateBps,
} from '@/utils/stake-client'
import { StakeOrderList } from '@/components/pages/stake/stake-order-list'
import { useUiText } from '@/utils/use-ui-text'

/**
 * 長期質押 — 静态复刻视觉 + 中心化后端逻辑
 * 样式值取自 doc/ref-site/bundle/chunks/longterm-v3GwtUCv.css
 * （原站 rem 基准：1rem = 16px）
 */

type Period = 180 | 360

const STAKE_TYPE_BY_PERIOD: Record<Period, 'FIXED_180' | 'FIXED_360'> = {
  180: 'FIXED_180',
  360: 'FIXED_360',
}

const panelStyle: React.CSSProperties = {
  border: '1px solid rgba(240, 232, 255, 0.95)',
  borderRadius: 10,
  background: 'linear-gradient(145deg, rgba(8, 18, 91, 0.94), rgba(5, 10, 69, 0.98))',
  boxShadow:
    'inset 4px 0 9px rgba(0, 126, 255, 0.42), inset -4px 0 9px rgba(196, 32, 255, 0.42), 0 0 6px rgba(130, 48, 255, 0.35)',
}

const innerBoxStyle: React.CSSProperties = {
  border: '1px solid rgba(176, 128, 255, 0.82)',
  borderRadius: 8,
  background: 'rgba(5, 15, 70, 0.72)',
  boxShadow: 'inset 0 0 7px rgba(83, 72, 255, 0.24)',
}

const gradientButtonStyle: React.CSSProperties = {
  borderRadius: 30,
  background: 'linear-gradient(90deg, #6253d9, #ad29ff)',
  boxShadow: '0 4.5px 11px rgba(70, 30, 255, 0.3)',
}

// 简单本金单利估算（非复利，仅供参考）
function estimateReturns(amount: number, period: Period, rate: StakeRateBps | undefined) {
  if (!rate || !(amount > 0)) return null
  const totalBps = rate.total
  return {
    cycleTotal: (amount * totalBps) / 10000 * (period / 365),
    per6h: (amount * totalBps) / 10000 / 1460,
    floating: rate.bonus > 0 ? (amount * rate.bonus) / 10000 * (period / 365) : null,
  }
}

function PanelHeading({
  icon,
  title,
  extra,
}: {
  icon: string
  title: string
  extra?: React.ReactNode
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-[7px] text-base font-medium text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={icon} alt="" className="h-4 w-4 shrink-0" />
        <span>{title}</span>
      </div>
      {extra}
    </div>
  )
}

export default function LongtermStakePage() {
  const router = useRouter()
  const tt = useUiText()
  const [period, setPeriod] = useState<Period>(180)
  const [orderTab, setOrderTab] = useState<Period>(180)
  const [amount, setAmount] = useState('')
  const [calcOpen, setCalcOpen] = useState(false)

  const { info, userStake, loading, ktbBalance, ktbBalanceReady, refetch } = useStakeData()
  const {
    pending,
    redeemingId,
    errorMessage,
    successMessage,
    clearMessages,
    submitStake,
    redeemOrder,
  } = useStakeActions(refetch)

  const totalStaking = toNum(info?.totalStaking)
  const tokenPrice = info?.tokenPrice ? toNum(info.tokenPrice) : null
  const totalValue = tokenPrice != null ? totalStaking * tokenPrice : null
  const activeStaked = toNum(userStake?.summary?.activeStaked)

  const parsedAmount = Number(amount)
  const amountValid = amount.trim() !== '' && Number.isFinite(parsedAmount) && parsedAmount > 0
  const rate = info?.rates?.[STAKE_TYPE_BY_PERIOD[period]]
  const est = amountValid ? estimateReturns(parsedAmount, period, rate) : null
  const periodNote =
    period === 180
      ? tt('180 天週期，每 6 小時爆塊一次，收益直接計入訂單額度。另有浮動收益，本金按 180 天總基數每 6 小時釋放。')
      : tt('360 天週期，每 6 小時爆塊一次，收益直接計入訂單額度。另有浮動收益，本金按 360 天總基數每 6 小時釋放。')

  const tabOrders = useMemo(
    () => (userStake?.orders ?? []).filter((order) => order.stake_type === STAKE_TYPE_BY_PERIOD[orderTab]),
    [userStake, orderTab],
  )

  const balanceText = !ktbBalanceReady ? '--' : ktbBalance == null ? '--' : formatToken(ktbBalance, 4)

  const handleMax = () => {
    if (ktbBalance != null && ktbBalance > 0) {
      setAmount(String(floorToDecimals(ktbBalance, 6)))
    }
  }

  const handleSubmit = async () => {
    const ok = await submitStake({
      stakeType: STAKE_TYPE_BY_PERIOD[period],
      amount,
      collectionWallet: info?.collectionWallet,
      ktbTokenAddress: info?.ktbTokenAddress,
      ktbBalance,
    })
    if (ok) setAmount('')
  }

  return (
    <div
      className="min-h-screen pb-[25px]"
      style={{
        background: "#08064d url('/static/team/0.webp') center top / cover no-repeat",
      }}
    >
      <div className="px-[15px] pt-4 text-white">
        {/* ===== 全網統計 panel ===== */}
        <section className="px-[15px] py-[11px]" style={panelStyle}>
          <div className="flex min-h-[31px] items-center justify-between gap-3">
            <span className="max-w-[58%] text-[13px] leading-[1.35] text-[#b8bfd5]">{tt('全網總質押 KTB')}</span>
            <span className="text-right text-lg font-semibold text-[#f4f2ff]">
              {loading && !info ? '--' : formatTotal(totalStaking, 2)}
            </span>
          </div>
          <div className="flex min-h-[31px] items-center justify-between gap-3">
            <span className="max-w-[58%] text-[13px] leading-[1.35] text-[#b8bfd5]">{tt('全網參與質押人數')}</span>
            <span className="text-right text-lg font-semibold text-[#f4f2ff]">
              {info ? (info.activeUsers ?? 0) : '--'}
            </span>
          </div>
          <div className="flex min-h-[31px] items-center justify-between gap-3">
            <span className="max-w-[58%] text-[13px] leading-[1.35] text-[#b8bfd5]">{tt('總質押 KTB 價值')}</span>
            <span className="text-right text-lg font-semibold text-[#f4f2ff]">
              {totalValue != null ? `$ ${formatTotal(totalValue, 2)}` : '--'}
            </span>
          </div>
        </section>

        {/* ===== 個人質押 panel ===== */}
        <section
          className="mt-[15px] flex min-h-[53px] items-center justify-between gap-[10px] px-[15px] py-[11px]"
          style={panelStyle}
        >
          <span className="max-w-[58%] text-[13px] leading-[1.35] text-[#b8bfd5]">{tt('當前個人質押 KTB')}</span>
          <span className="text-right text-[19px] font-semibold text-[#b64dff]">
            {userStake ? formatTotal(activeStaked, 2) : '0.00'}
          </span>
        </section>

        {/* ===== 長期質押 週期選擇 panel ===== */}
        <section className="mt-[15px] p-[14px]" style={panelStyle}>
          <PanelHeading icon="/static/staking/4.webp" title={tt('長期質押')} />
          <div className="grid grid-cols-2 gap-[13px]">
            {([180, 360] as Period[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className="flex min-h-[36px] items-center justify-center rounded-[25px] text-[15px] transition-colors"
                style={
                  period === p
                    ? {
                        background: 'linear-gradient(90deg, #6254dc, #ad28ff)',
                        color: '#fff',
                        boxShadow: '0 4px 10px rgba(105, 47, 255, 0.28)',
                        border: '0.5px solid transparent',
                      }
                    : { border: '0.5px solid #9aa1b9', color: '#c1c7d8' }
                }
              >
                {tt('{period} 天', { period: p })}
              </button>
            ))}
          </div>
          <div
            className="mt-3 flex items-start gap-[7px] rounded-[7px] px-[10px] py-[9px] text-[11px] leading-[1.55] text-[#b8bfd5]"
            style={{
              border: '0.5px solid rgba(162, 124, 255, 0.85)',
              background: 'rgba(5, 14, 76, 0.62)',
            }}
          >
            <span className="flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-full border border-[#b8bfd5] text-[10px] italic leading-none">
              i
            </span>
            <span>{periodNote}</span>
          </div>
        </section>

        {/* ===== 質押金額 panel ===== */}
        <section className="mt-[15px] p-[14px]" style={panelStyle}>
          <PanelHeading
            icon="/static/staking/1.webp"
            title={tt('質押金額')}
            extra={
              <button
                type="button"
                onClick={() => setCalcOpen(true)}
                className="flex min-h-[24px] shrink-0 items-center justify-center gap-[5px] rounded-[20px] px-2 text-xs text-white"
                style={{ background: 'rgba(118, 52, 220, 0.5)' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/static/staking/3.webp" alt="" className="h-[13px] w-[13px]" />
                {tt('收益計算器')}
              </button>
            }
          />

          {/* 輸入框 */}
          <div className="px-[10px] pb-[10px] pt-[13px]" style={innerBoxStyle}>
            <div className="mb-[9px] flex items-center justify-between gap-2 text-[12.5px] text-[#b8bfd5]">
              <span>{tt('質押數量')}</span>
              <span className="text-right text-[#bd5cff]">{tt('餘額：{balance} KTB', { balance: balanceText })}</span>
            </div>
            <div
              className="flex h-9 items-center pl-[9px] pr-[3px]"
              style={{ border: '0.5px solid rgba(95, 108, 225, 0.9)', borderRadius: 6 }}
            >
              <input
                value={amount}
                onChange={(e) => {
                  const v = e.target.value
                  if (/^\d*\.?\d*$/.test(v)) {
                    clearMessages()
                    setAmount(v)
                  }
                }}
                inputMode="decimal"
                className="min-w-0 flex-1 bg-transparent text-lg text-white outline-none"
              />
              <button
                type="button"
                onClick={handleMax}
                className="rounded-[5px] px-[13px] py-[7px] text-sm text-white"
                style={{ background: '#b45aff' }}
              >
                {tt('MAX')}
              </button>
            </div>
          </div>

          {/* 收益預估（简单单利估算，仅供参考） */}
          <div className="mt-3 px-[10px] py-[11px]" style={innerBoxStyle}>
            {[
              {
                label: tt('預計週期總收益（估算）'),
                value: est ? `${formatToken(est.cycleTotal, 6)} KTB` : '--',
              },
              {
                label: tt('每 6 小時爆塊收益'),
                value: est ? `${formatToken(est.per6h, 6)} KTB` : '--',
              },
              {
                label: tt('額外浮動收益（估算）'),
                value: est ? (est.floating != null ? `${formatToken(est.floating, 6)} KTB` : '--') : '--',
              },
            ].map((row) => (
              <div
                key={row.label}
                className="flex min-h-[29px] items-center justify-between gap-[9px] text-[12.5px] text-[#b8bfd5]"
              >
                <span className="max-w-[65%]">{row.label}</span>
                <span className="text-right text-white">{row.value}</span>
              </div>
            ))}
          </div>

          {errorMessage ? (
            <div className="mt-[10px] text-center text-[12px] leading-[1.5] text-[#ff6b81]">{tt(errorMessage)}</div>
          ) : null}
          {successMessage ? (
            <div className="mt-[10px] text-center text-[12px] leading-[1.5] text-[#59e866]">{tt(successMessage)}</div>
          ) : null}

          <button
            type="button"
            disabled={pending}
            onClick={handleSubmit}
            className={`mt-[17px] flex min-h-[45px] w-full items-center justify-center px-3 py-[6px] text-center text-base font-semibold text-white ${pending ? 'opacity-60' : ''}`}
            style={gradientButtonStyle}
          >
            {pending ? tt('處理中…') : tt('確認質押')}
          </button>
        </section>

        {/* ===== 長期質押訂單 panel ===== */}
        <section className="mt-[15px] p-[14px] pb-4" style={panelStyle}>
          <PanelHeading
            icon="/static/staking/2.webp"
            title={tt('長期質押訂單')}
            extra={
              <button
                type="button"
                onClick={() => router.push('/turbine')}
                title={tt('前往渦輪頁領取收益')}
                className="flex min-h-[24px] min-w-[65px] shrink-0 items-center justify-center gap-[5px] rounded-[20px] px-2 text-xs text-white"
                style={{ background: 'linear-gradient(90deg, #6253d9, #a326ff)' }}
              >
                {tt('一鍵領取')}
              </button>
            }
          />
          <div
            className="grid grid-cols-2 rounded-[25px] p-[3px]"
            style={{ background: 'rgba(50, 60, 124, 0.72)' }}
          >
            {([180, 360] as Period[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setOrderTab(p)}
                className="flex min-h-[34px] items-center justify-center rounded-[25px] text-[15px]"
                style={
                  orderTab === p
                    ? { background: 'linear-gradient(90deg, #6253d9, #ad29ff)', color: '#fff' }
                    : { color: '#b8bfd5' }
                }
              >
                {tt('{period} 天', { period: p })}
              </button>
            ))}
          </div>
          <div className="mt-[10px]">
            <StakeOrderList
              orders={tabOrders}
              emptyText={tt('暫無質押訂單')}
              pending={pending}
              redeemingId={redeemingId}
              onRedeem={(order) => void redeemOrder(order)}
              boxStyle={innerBoxStyle}
            />
          </div>
        </section>
      </div>

      {/* ===== 收益計算器彈窗 ===== */}
      {calcOpen && (
        <CalculatorModal
          onClose={() => setCalcOpen(false)}
          rates={info?.rates ?? {}}
          tokenPrice={tokenPrice}
        />
      )}
    </div>
  )
}

function CalculatorModal({
  onClose,
  rates,
  tokenPrice,
}: {
  onClose: () => void
  rates: Record<string, StakeRateBps | undefined>
  tokenPrice: number | null
}) {
  const tt = useUiText()
  const [calcAmount, setCalcAmount] = useState('100')
  const [calcPeriod, setCalcPeriod] = useState<Period>(180)

  const parsed = Number(calcAmount)
  const valid = calcAmount.trim() !== '' && Number.isFinite(parsed) && parsed > 0
  const rate = rates[STAKE_TYPE_BY_PERIOD[calcPeriod]]
  const est = valid ? estimateReturns(parsed, calcPeriod, rate) : null
  const futureValue =
    est && tokenPrice != null ? (parsed + est.cycleTotal) * tokenPrice : null

  return (
    <div
      className="fixed inset-0 z-[10000] flex flex-col items-center justify-center px-[15px] pb-[18px] pt-[30px]"
      style={{ background: 'rgba(0, 0, 8, 0.82)', backdropFilter: 'blur(1px)' }}
      onClick={onClose}
    >
      <div
        className="max-h-[calc(100vh-110px)] w-full overflow-y-auto rounded-[20px] px-[15px] pb-[21px] pt-[17px] text-white"
        style={{ background: '#18184f', boxShadow: '0 6px 30px rgba(141, 35, 255, 0.22)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-center gap-2 text-[19px] font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/static/staking/3.webp" alt="" className="h-[18px] w-[18px]" style={{ filter: 'brightness(0) invert(1)' }} />
          {tt('收益計算器')}
        </div>

        <div className="mt-[21px] text-sm leading-[1.35] text-[#c1c7d8]">{tt('質押數量')}</div>
        <div
          className="mt-[11px] flex min-h-[38px] items-center px-[14px] text-[17px]"
          style={{
            border: '0.5px solid rgba(99, 117, 223, 0.9)',
            borderRadius: 6,
            background: 'rgba(1, 11, 70, 0.85)',
          }}
        >
          <input
            value={calcAmount}
            onChange={(e) => {
              const v = e.target.value
              if (/^\d*\.?\d*$/.test(v)) setCalcAmount(v)
            }}
            inputMode="decimal"
            className="min-w-0 flex-1 bg-transparent text-[17px] text-white outline-none"
          />
          <span className="shrink-0 font-semibold">KTB</span>
        </div>

        <div className="mt-[19px] text-sm leading-[1.35] text-[#c1c7d8]">{tt('質押週期')}</div>
        <div className="mt-[11px] grid grid-cols-2 gap-[14px]">
          {([180, 360] as Period[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setCalcPeriod(p)}
              className="flex min-h-[36px] items-center justify-center rounded-[25px] px-[9px] py-[5px] text-center text-[15px]"
              style={
                calcPeriod === p
                  ? {
                      background: 'linear-gradient(90deg, #6253d9, #ad29ff)',
                      color: '#fff',
                      boxShadow: '0 4px 10px rgba(99, 38, 255, 0.25)',
                      border: '0.5px solid transparent',
                    }
                  : { border: '0.5px solid #9da4b9', color: '#c1c7d8' }
              }
            >
              {tt('{period} 天', { period: p })}
            </button>
          ))}
        </div>

        <div className="mt-[17px]">
          {[
            {
              label: tt('預計週期總收益（估算）'),
              value: est ? `${formatToken(est.cycleTotal, 6)} KTB` : '--',
            },
            {
              label: tt('每 6 小時爆塊收益'),
              value: est ? `${formatToken(est.per6h, 6)} KTB` : '--',
            },
            {
              label: tt('額外浮動收益（估算）'),
              value: est && est.floating != null ? `${formatToken(est.floating, 6)} KTB` : '--',
            },
            {
              label: tt('日化參考收益率'),
              value: rate && rate.total > 0 ? `${((rate.total / 10000 / 365) * 100).toFixed(4)}%` : '--',
            },
          ].map((row) => (
            <div
              key={row.label}
              className="flex min-h-[29px] items-center justify-between gap-3 text-[13px] text-[#c1c7d8]"
            >
              <span className="max-w-[62%] leading-[1.35]">{row.label}</span>
              <span className="shrink-0 text-right text-white">{row.value}</span>
            </div>
          ))}
        </div>

        <div className="mt-[14px] text-sm leading-[1.35] text-[#c1c7d8]">{tt('當前代幣價格')}</div>
        <div
          className="mt-[11px] flex min-h-[38px] items-center break-all px-[14px] text-[17px]"
          style={{
            border: '0.5px solid rgba(99, 117, 223, 0.9)',
            borderRadius: 6,
            background: 'rgba(1, 11, 70, 0.85)',
          }}
        >
          {tokenPrice != null ? `$ ${tokenPrice}` : '--'}
        </div>

        <div className="mt-[17px] flex min-h-[29px] items-center justify-between gap-3 text-[13px] text-[#c1c7d8]">
          <span className="max-w-[62%] leading-[1.35]">{tt('所有資產的未來價值（估算）')}</span>
          <span className="shrink-0 text-right text-white">
            {futureValue != null ? `$ ${futureValue.toFixed(6)}` : '--'}
          </span>
        </div>

        <div className="mt-[13px] flex justify-center">
          <button
            type="button"
            onClick={onClose}
            aria-label={tt('關閉')}
            className="flex h-[37px] w-[37px] shrink-0 items-center justify-center rounded-full text-lg text-white"
            style={{
              background: 'linear-gradient(90deg, #6253d9, #ad29ff)',
              boxShadow: '0 2.5px 9px rgba(0, 0, 0, 0.28)',
            }}
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  )
}

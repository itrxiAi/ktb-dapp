'use client';

import type { CSSProperties } from 'react';
import { formatTime, formatToken, toNum, type StakeOrderEnriched } from '@/utils/stake-client';
import { useUiText } from '@/utils/use-ui-text';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-[1.5rem] items-center justify-between gap-[0.625rem] text-[0.75rem] text-[#b8bfd5]">
      <span>{label}</span>
      <span className="text-right text-white">{value}</span>
    </div>
  );
}

export function StakeOrderList({
  orders,
  emptyText,
  pending,
  redeemingId,
  onRedeem,
  boxStyle,
}: {
  orders: StakeOrderEnriched[];
  emptyText: string;
  pending: boolean;
  redeemingId: number | null;
  onRedeem: (order: StakeOrderEnriched) => void;
  boxStyle: CSSProperties;
}) {
  const tt = useUiText();
  const statusLabels: Record<string, string> = {
    ACTIVE: tt('進行中'),
    REDEEMING: tt('贖回中'),
    CLOSED: tt('已結束'),
  };

  if (!orders.length) {
    return <div className="py-[0.9375rem] text-center text-[0.75rem] text-[#aeb5d0]">{emptyText}</div>;
  }

  return (
    <div className="flex flex-col gap-[0.625rem]">
      {orders.map((order) => {
        const redeemable = toNum(order.redeemablePrincipal);
        const redeeming = redeemingId === order.id;
        const disabled = pending || redeemingId != null || !order.canRedeem || redeemable <= 0 || order.status !== 'ACTIVE';
        return (
          <div key={order.id} className="rounded-[0.5rem] px-[0.625rem] py-[0.625rem]" style={boxStyle}>
            <div className="mb-[0.375rem] flex items-center justify-between gap-[0.5rem] text-[0.75rem]">
              <span className="text-[#b8bfd5]">
                {tt('訂單 #{id}', { id: order.id })}
                <span className="ml-[0.375rem] text-[#8f97b8]">{formatTime(order.created_at)}</span>
              </span>
              <span className={order.status === 'ACTIVE' ? 'text-[#59e866]' : 'text-[#aeb5d0]'}>
                {statusLabels[order.status] || order.status}
              </span>
            </div>
            <Row label={tt('剩餘本金')} value={`${formatToken(order.remainingPrincipal, 4)} KTB`} />
            <Row label={tt('未領取收益')} value={`${formatToken(order.unclaimedReward, 6)} KTB`} />
            <Row label={tt('已領取收益')} value={`${formatToken(order.claimedReward, 6)} KTB`} />
            <Row label={tt('可贖回本金')} value={`${formatToken(order.redeemablePrincipal, 4)} KTB`} />
            {order.status === 'ACTIVE' ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRedeem(order)}
                className={`mt-[0.5rem] flex h-[1.875rem] w-full items-center justify-center rounded-[1.25rem] text-[0.7813rem] font-semibold text-white ${disabled ? 'opacity-45' : ''}`}
                style={{ background: 'linear-gradient(90deg, #6253d9, #a326ff)' }}
              >
                {redeeming ? tt('贖回中…') : order.canRedeem && redeemable > 0 ? tt('贖回全部可贖回本金') : tt('暫不可贖回')}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

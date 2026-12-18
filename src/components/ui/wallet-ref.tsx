'use client'
import { useRef, createContext, useContext, ReactNode } from 'react';
import { useAppKit } from '@reown/appkit/react';
import { ENABLE_WALLET } from '@/config/wagmi';

// Create a context to hold the ref
const WalletRefContext = createContext<React.RefObject<HTMLDivElement> | null>(null);

// Provider component
export const WalletRefProvider = ({ children }: { children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  
  return (
    <WalletRefContext.Provider value={ref}>
      {children}
    </WalletRefContext.Provider>
  );
};

// Hook to use the ref
export const useWalletRef = () => {
  const context = useContext(WalletRefContext);
  if (!context) {
    throw new Error('useWalletRef must be used within a WalletRefProvider');
  }
  return context;
};

// Helper function to trigger wallet connect
export const triggerWalletConnect = () => {
  // Find a wallet connect button by common class names or data attributes
  const walletButton = document.querySelector('button[data-wallet-connect], button.wallet-connect-btn, button.connect-wallet');
  if (walletButton instanceof HTMLElement) {
    walletButton.click();
    return true;
  }
  return false;
};

// Hook to programmatically connect wallet
export const useWalletConnector = () => {
  // 静态复刻阶段（ENABLE_WALLET = false）：AppKit 未初始化，
  // useAppKit() 会直接抛错（"Please call createAppKit before using useAppKit hook"），
  // 因此降级为 no-op，让消费组件渲染 inert UI。
  // 说明：useAppKit 内部不含任何 React hook（仅读取模块级 modal 单例），
  // 按模块常量条件调用不会破坏 hook 顺序，运行时安全。
  // 业务恢复时把 src/config/wagmi.ts 的 ENABLE_WALLET 改为 true 即可恢复原始行为。
  if (!ENABLE_WALLET) {
    return { connectWallet: () => false };
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { open } = useAppKit();

  const connectWallet = () => {
    open();
    return true;
  };

  return { connectWallet };
};
"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  useAppKit,
  useAppKitAccount,
  useDisconnect,
} from "@reown/appkit/react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import IndexBtn from "./IndexBtn";
import { useSearchParams } from "next/navigation";
import { useSignMessage } from "wagmi";
import { USER_INIT } from "@/constants";
import { normalizeReferrerAddressInput, REFERRER_STORAGE_KEY } from "@/utils/login";
import { generateOperationHash } from "@/utils/operation";

interface Props {
  size?: "small";
  className?: string;
}

const MyConnectButton: React.FC<Props> = ({ size, className }) => {
  const { address, isConnected } = useAppKitAccount();
  const { open } = useAppKit();
  const { disconnect } = useDisconnect();
  const t = useTranslations("wallet");
  const tLogin = useTranslations("login");
  const searchParams = useSearchParams();
  const [mounted, setMounted] = useState(false);
  const [loginError, setLoginError] = useState("");
  const { signMessageAsync } = useSignMessage();
  const loginAttemptRef = useRef<string | null>(null);
  const signingInRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const resolveReferrer = useCallback((): { referrer: string; error?: string } => {
    const raw = searchParams.get("ref") || (typeof window !== "undefined" ? localStorage.getItem(REFERRER_STORAGE_KEY) : "");
    if (!raw) return { referrer: "", error: "REFERRAL_REQUIRED" };
    try {
      return { referrer: normalizeReferrerAddressInput(raw) };
    } catch {
      return { referrer: "", error: "INVALID_REFERRER_ADDRESS" };
    }
  }, [searchParams]);

  const displayLoginError = useCallback((message: string) => {
    if (message === "REFERRAL_REQUIRED") return tLogin("referralRequired");
    if (message === "INVALID_REFERRER_ADDRESS") return tLogin("invalidReferrer");
    if (message === "CANNOT_REFER_SELF") return tLogin("cannotReferSelf");
    if (message === "DIRECT_REFERRAL_LIMIT") return tLogin("referralLimit");
    return message;
  }, [tLogin]);

  const signIn = useCallback(async (userAddress: string, referrer: string) => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    setLoginError("");

    try {
      const timestamp = Date.now();
      const normalizedReferrer = normalizeReferrerAddressInput(referrer);
      const message = await generateOperationHash({
        operationType: USER_INIT,
        amount: 0,
        walletAddress: userAddress,
        description: normalizedReferrer,
        timestamp,
      });
      const signature = await signMessageAsync({ message });
      const response = await fetch("/api/user/init", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          walletAddress: userAddress.toLowerCase(),
          referrer: normalizedReferrer,
          timestamp,
          signature,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to create user");

      if (data?.data) {
        sessionStorage.setItem("userData", JSON.stringify(data.data));
        window.dispatchEvent(new CustomEvent("ktb-user-initialized", {
          detail: { address: userAddress.toLowerCase() },
        }));
      }
    } catch (error) {
      sessionStorage.removeItem("userData");
      const message = error instanceof Error ? error.message : String(error);
      setLoginError(displayLoginError(message));
      console.error("Error signing in user:", error);
    } finally {
      signingInRef.current = false;
    }
  }, [displayLoginError, signMessageAsync]);

  const prepareLogin = useCallback(async (userAddress: string) => {
    try {
      setLoginError("");
      const response = await fetch(`/api/user/info?address=${userAddress}`);
      const info = await response.json();
      if (!response.ok) throw new Error(info.error || "Failed to load user");

      if (info?.address) {
        await signIn(userAddress, "");
        return;
      }

      const { referrer, error } = resolveReferrer();
      if (!referrer && info?.root_bootstrap) {
        await signIn(userAddress, "");
        return;
      }
      if (error || !referrer) {
        sessionStorage.removeItem("userData");
        setLoginError(displayLoginError(error || "REFERRAL_REQUIRED"));
        await disconnect();
        return;
      }
      await signIn(userAddress, referrer);
    } catch (error) {
      setLoginError(displayLoginError(error instanceof Error ? error.message : String(error)));
    }
  }, [disconnect, displayLoginError, resolveReferrer, signIn]);

  useEffect(() => {
    if (!address || !isConnected) {
      loginAttemptRef.current = null;
      return;
    }

    const userAddress = address;
    let existingUserData: any = null;
    try {
      existingUserData = JSON.parse(sessionStorage.getItem("userData") || "{}");
    } catch {
      sessionStorage.removeItem("userData");
    }

    if (existingUserData?.address && userAddress.toLowerCase() === existingUserData.address.toLowerCase()) {
      return;
    }

    const attemptKey = userAddress.toLowerCase();
    if (loginAttemptRef.current === attemptKey) return;
    loginAttemptRef.current = attemptKey;
    void prepareLogin(userAddress);
  }, [address, isConnected, prepareLogin]);

  const openWalletModal = async () => {
    if (isConnected) {
      sessionStorage.removeItem("userData");
      await disconnect();
    } else {
      setLoginError("");
      open();
    }
  };

  return (
    <div style={{ position: "relative" }} className={className}>
      <div className="flex ">
        <IndexBtn
          isConnectWallet={true}
          height={size === "small" ? "2.5rem" : "3.25rem"}
          fontSize={size === "small" ? "1rem" : "1.25rem"}
          size={size}
          onClick={openWalletModal}
        >
          <span className="flex items-center gap-1">
            <Image
              src="/static/common/utils/wallet.webp"
              alt="Wallet"
              width={12}
              height={12}
              className="h-[0.7188rem] w-[0.7588rem] object-contain"
            />
            {!mounted
              ? t("connect_wallet") || "Connect Wallet"
              : address
              ? `${address.slice(0, 4)}...${address.slice(-4)}`
              : t("connect_wallet") || "Connect Wallet"}
          </span>
        </IndexBtn>
      </div>
      {loginError && (
        <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-lg border border-red-800 bg-red-950/95 p-2 text-xs text-red-100">
          <div>{loginError}</div>
          {address && (
            <button
              type="button"
              className="mt-2 rounded bg-red-800 px-2 py-1 text-white hover:bg-red-700"
              onClick={() => {
                loginAttemptRef.current = null;
                void prepareLogin(address);
              }}
            >
              {tLogin("retry")}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const ConnectWallet: React.FC<Props> = ({ size, className }) => {
  return <MyConnectButton size={size} className={className} />;
};

export default ConnectWallet;

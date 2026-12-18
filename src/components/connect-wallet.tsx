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
import { normalizeReferralCodeInput } from "@/utils/login";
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
  const [showReferralPrompt, setShowReferralPrompt] = useState(false);
  const [referralInput, setReferralInput] = useState("");
  const [referralError, setReferralError] = useState("");
  const [isSigningIn, setIsSigningIn] = useState(false);
  const { signMessageAsync } = useSignMessage();
  const loginAttemptRef = useRef<string | null>(null);
  const signingInRef = useRef(false);

  // Only show the wallet button after mounting to avoid hydration errors
  useEffect(() => {
    setMounted(true);
  }, []);

  const signIn = useCallback(async (userAddress: string, referralCode: string, referralFlow: boolean) => {
    if (signingInRef.current) return;
    signingInRef.current = true;
    setIsSigningIn(true);
    setLoginError("");
    setReferralError("");

    try {
      const timestamp = Date.now();
      const normalizedReferralCode = normalizeReferralCodeInput(referralCode);
      const message = await generateOperationHash({
        operationType: USER_INIT,
        amount: 0,
        walletAddress: userAddress,
        description: normalizedReferralCode,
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
          referralCode: normalizedReferralCode,
          timestamp,
          signature,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to create user");

      if (data?.data) {
        sessionStorage.setItem("userData", JSON.stringify(data.data));
        setShowReferralPrompt(false);
        window.dispatchEvent(new CustomEvent("ktb-user-initialized", {
          detail: { address: userAddress.toLowerCase() },
        }));
      }
    } catch (error) {
      sessionStorage.removeItem("userData");
      const message = error instanceof Error ? error.message : String(error);
      if (referralFlow) {
        setReferralError(message);
      } else {
        setLoginError(message);
      }
      console.error("Error signing in user:", error);
    } finally {
      signingInRef.current = false;
      setIsSigningIn(false);
    }
  }, [signMessageAsync]);

  const prepareLogin = useCallback(async (userAddress: string) => {
    try {
      setLoginError("");
      const response = await fetch(`/api/user/info?address=${userAddress}`);
      const info = await response.json();
      if (!response.ok) throw new Error(info.error || "Failed to load user");

      if (!info?.address) {
        setReferralInput(searchParams.get("ref") || "");
        setReferralError("");
        setShowReferralPrompt(true);
        return;
      }

      await signIn(userAddress, "", false);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : String(error));
    }
  }, [searchParams, signIn]);

  // Handle signed login and user creation when wallet is connected
  useEffect(() => {
    if (!address || !isConnected) {
      loginAttemptRef.current = null;
      setShowReferralPrompt(false);
      setReferralError("");
      setLoginError("");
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

  const submitReferralLogin = () => {
    if (!address) return;
    const referralCode = referralInput.trim();
    if (!referralCode) {
      setReferralError(tLogin("referralRequired"));
      return;
    }
    void signIn(address, referralCode, true);
  };

  const cancelReferralLogin = async () => {
    setShowReferralPrompt(false);
    setReferralError("");
    sessionStorage.removeItem("userData");
    await disconnect();
  };

  // Function to handle wallet modal opening
  /* const openWalletModal = useCallback(() => {
    if (publicKey) {
      disconnect();
    } else {
      // Open the wallet modal using the proper wallet adapter method
      setVisible(true);
    }
  }, [publicKey, disconnect, setVisible]); */

  const openWalletModal = async () => {
    if (isConnected) {
      sessionStorage.removeItem("userData");
      await disconnect();
    } else {
      // Open Reown AppKit modal
      open();
    }
  };

  return (
    <div style={{ position: "relative" }} className={className}>
      {/* Custom styled button using IndexBtn */}
      <div className="flex ">
        {/* <div
          className=" rounded-1 flex flex-col justify-center items-center"
          style={{
            backgroundImage: `url(/images/earning/top-bg.png)`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            height: "32px",
            borderRadius: "6px",
            paddingRight: "20px",
            marginRight: "-20px",
            paddingTop: "5px",
          }}
        >
          <img src="/images/earning/net.png" alt="" className="w-2 h-4" />
          <span
            className="text-sm text-[#FFFFFFB5]"
            style={{ transform: "scale(0.5)" }}
          >
            网络
          </span>
        </div> */}
        {/* <img src="/images/v2/wallet.png" alt="" className="w-4 h-4" /> */}
        <IndexBtn
          isConnectWallet={true}
          height={size === "small" ? "40px" : "52px"}
          fontSize={size === "small" ? "16px" : "20px"}
          size={size}
          onClick={openWalletModal}
        >
          <span className="flex items-center gap-1">
            {/* <WalletOutlined className="text-white" /> */}
            <Image
              src="/static/common/utils/wallet.webp"
              alt="Wallet"
              width={12}
              height={12}
              className="h-[11.5px] w-[12.14px] object-contain"
            />
            {!mounted
              ? t("connect_wallet") || "Connect Wallet"
              : address
              ? `${address.slice(0, 4)}...${address.slice(-4)}`
              : t("connect_wallet") || "Connect Wallet"}
          </span>
        </IndexBtn>
      </div>
      {loginError && !showReferralPrompt && (
        <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-lg border border-red-800 bg-red-950/95 p-2 text-xs text-red-100">
          <div>{loginError}</div>
          {address && (
            <button
              type="button"
              className="mt-2 rounded bg-red-800 px-2 py-1 text-white hover:bg-red-700"
              onClick={() => void prepareLogin(address)}
            >
              {tLogin("retry")}
            </button>
          )}
        </div>
      )}
      {showReferralPrompt && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4">
          <div className="w-[90%] max-w-md rounded-xl border-2 border-blue-500 bg-black p-6" style={{ boxShadow: "0 0 30px rgba(59, 130, 246, 0.6)" }}>
            <h3 className="mb-2 text-center text-sm font-bold text-white">
              {tLogin("referralTitle")}
            </h3>
            <p className="mb-4 text-center text-xs text-gray-300">
              {tLogin("referralDescription")}
            </p>
            <input
              value={referralInput}
              onChange={(event) => setReferralInput(event.target.value)}
              placeholder={tLogin("referralPlaceholder")}
              disabled={isSigningIn}
              className="w-full rounded-lg border border-gray-700 bg-gray-800 p-3 text-center text-lg text-white outline-none focus:border-blue-500"
            />
            {referralError && (
              <p className="mt-2 text-sm text-red-500">{referralError}</p>
            )}
            <div className="mt-4 flex w-full gap-4">
              <button
                type="button"
                onClick={() => void cancelReferralLogin()}
                disabled={isSigningIn}
                className="flex-1 rounded-lg bg-gray-800 px-4 py-2 font-medium text-white transition-colors hover:bg-gray-700 disabled:opacity-50"
              >
                {tLogin("cancel")}
              </button>
              <button
                type="button"
                onClick={submitReferralLogin}
                disabled={isSigningIn}
                className="flex-1 rounded-lg px-4 py-3 font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                style={{ background: "linear-gradient(270deg, #2563EB 0%, #60A5FA 100%)" }}
              >
                {isSigningIn ? tLogin("signing") : tLogin("signIn")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ConnectWallet: React.FC<Props> = ({ size, className }) => {
  return <MyConnectButton size={size} className={className} />;
};

export default ConnectWallet;

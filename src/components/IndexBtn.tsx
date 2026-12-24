"use client";

import React from "react";

interface IndexBtnProps {
  children: React.ReactNode;
  onClick?: () => void;
  height?: string;
  fontSize?: string;
  size?: "small" | undefined;
  isConnectWallet?: boolean;
}

const IndexBtn: React.FC<IndexBtnProps> = ({
  children,
  onClick,
  height = "3.25rem",
  fontSize = "1.25rem",
  size,
  isConnectWallet = false,
}) => {
  // Special styling for connect wallet button
  if (isConnectWallet) {
    return (
      <button
        data-wallet-connect
        className="transition-all duration-200 hover:brightness-110"
        onClick={onClick}
        style={{
          height: "1.8125rem",
          borderRadius: "0.4063rem",
          color: "#fff",
          border: "none",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 600,
          whiteSpace: "nowrap",
          padding: "0.4375rem 0.625rem",
          background: "linear-gradient(91deg, #b565ff 0%, #3a0ea9 100%)",
        }}
      >
        <span
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "0.6875rem",
            lineHeight: "1",
            gap: "0.1875rem",
          }}
        >
          {children}
        </span>
      </button>
    );
  }

  // Original styling for other buttons
  return (
    <button
      className="bg-gradient-to-r from-[#0066CC] to-[#50C8FF] hover:bg-gradient-to-r hover:from-[#B3FFE6] hover:to-[#50C8FF] transition-all duration-300"
      onClick={onClick}
      style={{
        height,
        padding: "0.625rem 1.25rem",
        borderRadius: "0.375rem",
        color: "#fff",
        border: "none",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: 600,
        transition: "all 0.3s ease",
        whiteSpace: "nowrap",
        minWidth: size === "small" ? "8.75rem" : "10rem",
        boxShadow: "0rem 0.25rem 0.25rem 0rem rgba(80, 200, 255, 0.18)",
      }}
    >
      <span
        style={{
          fontSize: "0.75rem",
          lineHeight: "1rem",
        }}
      >
        {children}
      </span>
    </button>
  );
};

export default IndexBtn;

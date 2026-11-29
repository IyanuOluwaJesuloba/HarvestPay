"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BN } from "@coral-xyz/anchor";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMintInstruction,
  createMintToInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  History,
  Leaf,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sprout,
  Store,
  AlertTriangle,
} from "lucide-react";
import {
  DEFAULT_PROGRAM_ID,
  FarmerProfileAccount,
  formatUsdc,
  getExplorerAddressUrl,
  getExplorerTxUrl,
  getFarmerProfilePda,
  getOrderPda,
  getOrderStatusLabel,
  getReadonlyProgram,
  getSignedProgram,
  getVaultPda,
  isPlaceholderProgramId,
  ONE_USDC,
  OrderAccount,
  shortenAddress,
  USDC_DECIMALS,
} from "@/lib/harvestpay";

type TabId = "farmer" | "buyer" | "verify";

interface OrderWithKey {
  publicKey: PublicKey;
  account: OrderAccount;
}

interface Notice {
  type: "success" | "error" | "info";
  message: string;
  txSig?: string;
}

const PRODUCE_PRESETS = ["Tomatoes", "Yam Tubers", "Cassava", "Maize", "Cocoa"];

const DEADLINE_PRESETS = [
  { label: "1 min (Refund Test)", seconds: 60 },
  { label: "1 hour", seconds: 3600 },
  { label: "24 hours", seconds: 86400 },
];

export function HarvestPayDashboard() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { publicKey, sendTransaction } = wallet;

  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("farmer");

  // Program & Mint state
  const [programIdInput, setProgramIdInput] = useState(DEFAULT_PROGRAM_ID);
  const [mintInput, setMintInput] = useState("");
  const [mintBalance, setMintBalance] = useState<number | null>(null);
  const [solBalance, setSolBalance] = useState<number | null>(null);

  // On-chain data
  const [myProfile, setMyProfile] = useState<FarmerProfileAccount | null>(null);
  const [myProfilePda, setMyProfilePda] = useState<PublicKey | null>(null);
  const [orders, setOrders] = useState<OrderWithKey[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Buyer order form
  const [farmerAddress, setFarmerAddress] = useState("");
  const [produce, setProduce] = useState("Tomatoes");
  const [quantityKg, setQuantityKg] = useState("100");
  const [amountUsdc, setAmountUsdc] = useState("50");
  const [deadlineSeconds, setDeadlineSeconds] = useState(86400);

  // Verify history lookup
  const [lookupAddress, setLookupAddress] = useState("");
  const [lookupProfile, setLookupProfile] =
    useState<FarmerProfileAccount | null>(null);
  const [lookupProfilePda, setLookupProfilePda] = useState<PublicKey | null>(
    null
  );
  const [lookupLoading, setLookupLoading] = useState(false);

  // Action feedback
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [nowSec, setNowSec] = useState(0);

  useEffect(() => {
    setMounted(true);
    setNowSec(Math.floor(Date.now() / 1000));
    const savedMint = window.localStorage.getItem("harvestpay_demo_mint");
    if (savedMint) setMintInput(savedMint);
    const savedProgram = window.localStorage.getItem("harvestpay_program_id");
    if (savedProgram) setProgramIdInput(savedProgram);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const validProgramId = useMemo(() => {
    try {
      return new PublicKey(programIdInput.trim());
    } catch {
      return null;
    }
  }, [programIdInput]);

  const validMint = useMemo(() => {
    try {
      return mintInput.trim() ? new PublicKey(mintInput.trim()) : null;
    } catch {
      return null;
    }
  }, [mintInput]);

  const refreshData = useCallback(async () => {
    if (!validProgramId) return;
    setLoadingData(true);
    try {
      const program = getReadonlyProgram(
        connection,
        validProgramId.toBase58()
      );

      if (publicKey) {
        const lamports = await connection.getBalance(publicKey);
        setSolBalance(lamports / 1e9);

        const [profilePda] = getFarmerProfilePda(publicKey, validProgramId);
        setMyProfilePda(profilePda);
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const profile = await (program.account as any).farmerProfile.fetch(
            profilePda
          );
          setMyProfile(profile as FarmerProfileAccount);
        } catch {
          setMyProfile(null);
        }

        if (validMint) {
          try {
            const ata = getAssociatedTokenAddressSync(validMint, publicKey);
            const acc = await getAccount(connection, ata);
            setMintBalance(Number(acc.amount) / ONE_USDC);
          } catch {
            setMintBalance(0);
          }
        } else {
          setMintBalance(null);
        }
      } else {
        setMyProfile(null);
        setMyProfilePda(null);
        setSolBalance(null);
        setMintBalance(null);
      }

      if (!isPlaceholderProgramId(validProgramId.toBase58())) {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const allOrders = await (program.account as any).order.all();
          const sorted = (allOrders as OrderWithKey[]).sort((a, b) =>
            b.account.orderId.cmp(a.account.orderId)
          );
          setOrders(sorted);
        } catch {
          setOrders([]);
        }
      } else {
        setOrders([]);
      }
    } finally {
      setLoadingData(false);
    }
  }, [connection, publicKey, validMint, validProgramId]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleSaveProgramId = (val: string) => {
    setProgramIdInput(val);
    window.localStorage.setItem("harvestpay_program_id", val.trim());
  };

  const handleSaveMint = (val: string) => {
    setMintInput(val);
    window.localStorage.setItem("harvestpay_demo_mint", val.trim());
  };

  const handleCreateDemoMint = async () => {
    if (!publicKey || !sendTransaction) {
      setNotice({ type: "error", message: "Connect your Phantom wallet first." });
      return;
    }
    setSubmitting("mint");
    setNotice(null);
    try {
      const mintKeypair = Keypair.generate();
      const rent = await connection.getMinimumBalanceForRentExemption(MINT_SIZE);
      const ata = getAssociatedTokenAddressSync(
        mintKeypair.publicKey,
        publicKey
      );

      const tx = new Transaction().add(
        SystemProgram.createAccount({
          fromPubkey: publicKey,
          newAccountPubkey: mintKeypair.publicKey,
          space: MINT_SIZE,
          lamports: rent,
          programId: TOKEN_PROGRAM_ID,
        }),
        createInitializeMintInstruction(
          mintKeypair.publicKey,
          USDC_DECIMALS,
          publicKey,
          publicKey
        ),
        createAssociatedTokenAccountIdempotentInstruction(
          publicKey,
          ata,
          publicKey,
          mintKeypair.publicKey
        ),
        createMintToInstruction(
          mintKeypair.publicKey,
          ata,
          publicKey,
          1000 * ONE_USDC
        )
      );

      const sig = await sendTransaction(tx, connection, {
        signers: [mintKeypair],
      });
      await connection.confirmTransaction(sig, "confirmed");

      const newMintAddr = mintKeypair.publicKey.toBase58();
      handleSaveMint(newMintAddr);
      setNotice({
        type: "success",
        message: `Created Devnet Test USDC (${shortenAddress(newMintAddr)}) and minted 1,000 USDC to your wallet.`,
        txSig: sig,
      });
      await refreshData();
    } catch (err: unknown) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to create test mint.",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const handleMintMore = async () => {
    if (!publicKey || !sendTransaction || !validMint) return;
    setSubmitting("mint-more");
    setNotice(null);
    try {
      const ata = getAssociatedTokenAddressSync(validMint, publicKey);
      const tx = new Transaction().add(
        createAssociatedTokenAccountIdempotentInstruction(
          publicKey,
          ata,
          publicKey,
          validMint
        ),
        createMintToInstruction(
          validMint,
          ata,
          publicKey,
          500 * ONE_USDC
        )
      );
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      setNotice({
        type: "success",
        message: "Minted +500 Test USDC to your wallet.",
        txSig: sig,
      });
      await refreshData();
    } catch (err: unknown) {
      setNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Could not mint more tokens (are you the mint authority?).",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const handleInitFarmer = async () => {
    if (!publicKey || !validProgramId) return;
    setSubmitting("init_farmer");
    setNotice(null);
    try {
      const program = getSignedProgram(
        connection,
        wallet,
        validProgramId.toBase58()
      );
      const [profilePda] = getFarmerProfilePda(publicKey, validProgramId);
      const sig = await program.methods
        .initFarmer()
        .accountsPartial({
          farmerProfile: profilePda,
          authority: publicKey,
        })
        .rpc();
      await connection.confirmTransaction(sig, "confirmed");
      setNotice({
        type: "success",
        message: "Farmer profile initialized on-chain!",
        txSig: sig,
      });
      await refreshData();
    } catch (err: unknown) {
      setNotice({
        type: "error",
        message:
          err instanceof Error ? err.message : "Failed to initialize farmer.",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicKey || !validProgramId || !validMint) {
      setNotice({
        type: "error",
        message: "Connect wallet and set a valid SPL Test USDC Mint first.",
      });
      return;
    }

    let farmerPubkey: PublicKey;
    try {
      farmerPubkey = new PublicKey(farmerAddress.trim());
    } catch {
      setNotice({ type: "error", message: "Invalid farmer wallet address." });
      return;
    }

    const qty = Number(quantityKg);
    const amt = Number(amountUsdc);
    if (!produce.trim() || qty <= 0 || amt <= 0) {
      setNotice({
        type: "error",
        message: "Enter valid produce, quantity (kg), and USDC amount.",
      });
      return;
    }

    setSubmitting("create_order");
    setNotice(null);
    try {
      const program = getSignedProgram(
        connection,
        wallet,
        validProgramId.toBase58()
      );
      const orderId = new BN(Date.now());
      const [farmerProfilePda] = getFarmerProfilePda(
        farmerPubkey,
        validProgramId
      );
      const [orderPda] = getOrderPda(publicKey, orderId, validProgramId);
      const [vaultPda] = getVaultPda(orderPda, validProgramId);
      const buyerAta = getAssociatedTokenAddressSync(validMint, publicKey);

      const rawAmount = new BN(Math.round(amt * ONE_USDC));
      const rawQty = new BN(Math.round(qty));
      const deadline = new BN(Math.floor(Date.now() / 1000) + deadlineSeconds);

      const sig = await program.methods
        .createOrder(orderId, produce.trim(), rawQty, rawAmount, deadline)
        .accountsPartial({
          buyer: publicKey,
          farmerProfile: farmerProfilePda,
          mint: validMint,
          buyerTokenAccount: buyerAta,
          order: orderPda,
          vault: vaultPda,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc();

      await connection.confirmTransaction(sig, "confirmed");
      setNotice({
        type: "success",
        message: `Escrow order created (${amt} USDC locked for ${qty} kg ${produce}).`,
        txSig: sig,
      });
      await refreshData();
    } catch (err: unknown) {
      setNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Failed to create order. Ensure the farmer has initialized their profile and you have enough Test USDC.",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const handleConfirmDelivery = async (orderItem: OrderWithKey) => {
    if (!publicKey || !validProgramId) return;
    const key = orderItem.publicKey.toBase58();
    setSubmitting(`confirm-${key}`);
    setNotice(null);
    try {
      const program = getSignedProgram(
        connection,
        wallet,
        validProgramId.toBase58()
      );
      const { farmer, mint } = orderItem.account;
      const [farmerProfilePda] = getFarmerProfilePda(farmer, validProgramId);
      const [vaultPda] = getVaultPda(orderItem.publicKey, validProgramId);
      const farmerAta = getAssociatedTokenAddressSync(mint, farmer);

      // Ensure farmer ATA exists in the same transaction so release never fails.
      const createAtaIx = createAssociatedTokenAccountIdempotentInstruction(
        publicKey,
        farmerAta,
        farmer,
        mint
      );

      const sig = await program.methods
        .confirmDelivery()
        .accountsPartial({
          buyer: publicKey,
          order: orderItem.publicKey,
          farmerProfile: farmerProfilePda,
          mint,
          vault: vaultPda,
          farmerTokenAccount: farmerAta,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .preInstructions([createAtaIx])
        .rpc();

      await connection.confirmTransaction(sig, "confirmed");
      setNotice({
        type: "success",
        message: `Delivery confirmed! ${formatUsdc(orderItem.account.amount)} USDC released to farmer and recorded on-chain.`,
        txSig: sig,
      });
      await refreshData();
    } catch (err: unknown) {
      setNotice({
        type: "error",
        message:
          err instanceof Error ? err.message : "Failed to confirm delivery.",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const handleRefund = async (orderItem: OrderWithKey) => {
    if (!publicKey || !validProgramId) return;
    const key = orderItem.publicKey.toBase58();
    setSubmitting(`refund-${key}`);
    setNotice(null);
    try {
      const program = getSignedProgram(
        connection,
        wallet,
        validProgramId.toBase58()
      );
      const { mint } = orderItem.account;
      const [vaultPda] = getVaultPda(orderItem.publicKey, validProgramId);
      const buyerAta = getAssociatedTokenAddressSync(mint, publicKey);

      const sig = await program.methods
        .refund()
        .accountsPartial({
          buyer: publicKey,
          order: orderItem.publicKey,
          mint,
          vault: vaultPda,
          buyerTokenAccount: buyerAta,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc();

      await connection.confirmTransaction(sig, "confirmed");
      setNotice({
        type: "success",
        message: `Refund claimed! ${formatUsdc(orderItem.account.amount)} USDC returned to buyer.`,
        txSig: sig,
      });
      await refreshData();
    } catch (err: unknown) {
      setNotice({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to claim refund.",
      });
    } finally {
      setSubmitting(null);
    }
  };

  const handleLookupFarmer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validProgramId) return;
    let target: PublicKey;
    try {
      target = new PublicKey(lookupAddress.trim());
    } catch {
      setNotice({ type: "error", message: "Enter a valid Solana wallet address." });
      return;
    }
    setLookupLoading(true);
    setNotice(null);
    try {
      const program = getReadonlyProgram(
        connection,
        validProgramId.toBase58()
      );
      const [pda] = getFarmerProfilePda(target, validProgramId);
      setLookupProfilePda(pda);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const profile = await (program.account as any).farmerProfile.fetch(pda);
      setLookupProfile(profile as FarmerProfileAccount);
    } catch {
      setLookupProfile(null);
      setNotice({
        type: "info",
        message: "No HarvestPay farmer profile found for that address yet.",
      });
    } finally {
      setLookupLoading(false);
    }
  };

  const myFarmerOrders = useMemo(
    () =>
      publicKey
        ? orders.filter((o) => o.account.farmer.equals(publicKey))
        : [],
    [orders, publicKey]
  );

  const myBuyerOrders = useMemo(
    () =>
      publicKey
        ? orders.filter((o) => o.account.buyer.equals(publicKey))
        : [],
    [orders, publicKey]
  );

  const lookupOrders = useMemo(() => {
    if (!lookupProfile) return [];
    return orders.filter((o) =>
      o.account.farmer.equals(lookupProfile.authority)
    );
  }, [orders, lookupProfile]);

  const showPlaceholderWarning = isPlaceholderProgramId(programIdInput.trim());

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Sprout className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-slate-900">
                  HarvestPay
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                  Solana Devnet
                </span>
                <span className="hidden sm:inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 border border-amber-200">
                  RWA Escrow
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Escrow payments &amp; verifiable sales history for Nigerian farmers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {publicKey && solBalance !== null && (
              <div className="hidden md:flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
                <span>{solBalance.toFixed(2)} SOL</span>
                {mintBalance !== null && (
                  <>
                    <span className="text-slate-300">|</span>
                    <span className="text-emerald-700 font-semibold">
                      {mintBalance.toLocaleString()} Test USDC
                    </span>
                  </>
                )}
              </div>
            )}
            {mounted && <WalletMultiButton />}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        {/* Program & Demo Mint Config Bar */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Anchor Program ID (Devnet)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={programIdInput}
                  onChange={(e) => handleSaveProgramId(e.target.value)}
                  placeholder="Paste deployed Devnet Program ID"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                {validProgramId && (
                  <a
                    href={getExplorerAddressUrl(validProgramId.toBase58())}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Explorer <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Stablecoin Mint (Devnet Test USDC)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={mintInput}
                  onChange={(e) => handleSaveMint(e.target.value)}
                  placeholder="Click 'Mint Demo USDC' or paste SPL mint"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCreateDemoMint}
                  disabled={submitting !== null || !publicKey}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-50 cursor-pointer"
                >
                  <Coins className="h-3.5 w-3.5" />
                  {submitting === "mint" ? "Minting..." : "Mint Demo USDC"}
                </button>
                {validMint && publicKey && (
                  <button
                    type="button"
                    onClick={handleMintMore}
                    disabled={submitting !== null}
                    className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    title="Mint +500 Test USDC"
                  >
                    +500
                  </button>
                )}
              </div>
            </div>
          </div>

          {showPlaceholderWarning && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Using placeholder Program ID. Deploy{" "}
                <code className="font-mono font-semibold">
                  programs/harvestpay/src/lib.rs
                </code>{" "}
                to Solana devnet (e.g. via Solana Playground or Anchor CLI) and
                paste your deployed Program ID above.
              </span>
            </div>
          )}
        </section>

        {/* Notice Banner */}
        {notice && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
              notice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : notice.type === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-900"
                  : "border-sky-200 bg-sky-50 text-sky-900"
            }`}
          >
            <span className="font-medium">{notice.message}</span>
            {notice.txSig && (
              <a
                href={getExplorerTxUrl(notice.txSig)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 shadow-sm border border-emerald-200 hover:bg-emerald-50"
              >
                View on Solana Explorer <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}

        {/* Role Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setActiveTab("farmer")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                activeTab === "farmer"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Leaf className="h-4 w-4" />
              Farmer Portal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("buyer")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                activeTab === "buyer"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Store className="h-4 w-4" />
              Buyer Escrow
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("verify")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                activeTab === "verify"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Verify Sales History
            </button>
          </div>

          <button
            type="button"
            onClick={refreshData}
            disabled={loadingData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingData ? "animate-spin" : ""}`}
            />
            Refresh On-Chain State
          </button>
        </div>

        {/* TAB 1: FARMER PORTAL */}
        {activeTab === "farmer" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Farmer On-Chain Profile
                  </h2>
                  <p className="text-sm text-slate-500">
                    Every confirmed escrow delivery permanently increments your
                    verified sales count and USDC volume.
                  </p>
                </div>
                {myProfilePda && (
                  <a
                    href={getExplorerAddressUrl(myProfilePda.toBase58())}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Profile PDA: {shortenAddress(myProfilePda.toBase58())}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              {!publicKey ? (
                <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
                  Connect your Phantom wallet to create or view your Farmer
                  Profile.
                </div>
              ) : !myProfile ? (
                <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 sm:flex-row sm:items-center">
                  <div>
                    <h3 className="font-semibold text-emerald-950">
                      No Farmer Profile Found
                    </h3>
                    <p className="text-sm text-emerald-800">
                      Initialize your on-chain{" "}
                      <code className="font-mono text-xs">FarmerProfile</code>{" "}
                      PDA so buyers can create escrow orders for you.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleInitFarmer}
                    disabled={submitting !== null || showPlaceholderWarning}
                    className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Sprout className="h-4 w-4" />
                    {submitting === "init_farmer"
                      ? "Creating Profile..."
                      : "Create Farmer Profile"}
                  </button>
                </div>
              ) : (
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Completed Sales
                    </span>
                    <div className="mt-1 text-3xl font-bold text-slate-900">
                      {myProfile.completedSales.toString()}
                    </div>
                    <span className="text-xs text-emerald-700 font-medium">
                      Verified on-chain
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Total Sales Volume
                    </span>
                    <div className="mt-1 text-3xl font-bold text-emerald-700">
                      ${formatUsdc(myProfile.totalVolume)}
                    </div>
                    <span className="text-xs text-slate-500">
                      USDC settled via escrow
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Farmer Authority
                    </span>
                    <div className="mt-2 font-mono text-sm font-semibold text-slate-800">
                      {shortenAddress(myProfile.authority.toBase58(), 6)}
                    </div>
                    <a
                      href={getExplorerAddressUrl(
                        myProfile.authority.toBase58()
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                    >
                      View wallet <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            <OrderListSection
              title="Incoming Orders for You (Farmer)"
              emptyText="No escrow orders addressed to your farmer wallet yet."
              orders={myFarmerOrders}
              currentWallet={publicKey}
              nowSec={nowSec}
              submitting={submitting}
              onConfirm={handleConfirmDelivery}
              onRefund={handleRefund}
            />
          </div>
        )}

        {/* TAB 2: BUYER ESCROW */}
        {activeTab === "buyer" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <form
                onSubmit={handleCreateOrder}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
              >
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Create Escrow Order
                  </h2>
                  <p className="text-xs text-slate-500">
                    Lock Test USDC in a per-order PDA vault. Funds release only
                    when you confirm delivery (or refund after deadline).
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Farmer Wallet Address
                    </label>
                    {publicKey && (
                      <button
                        type="button"
                        onClick={() => setFarmerAddress(publicKey.toBase58())}
                        className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Use my wallet (demo)
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={farmerAddress}
                    onChange={(e) => setFarmerAddress(e.target.value)}
                    placeholder="Farmer Solana public key"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Produce
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={produce}
                    onChange={(e) => setProduce(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {PRODUCE_PRESETS.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setProduce(item)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                          produce === item
                            ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Quantity (kg)
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={quantityKg}
                      onChange={(e) => setQuantityKg(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Escrow Amount (USDC)
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={amountUsdc}
                      onChange={(e) => setAmountUsdc(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Delivery Deadline
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {DEADLINE_PRESETS.map((preset) => (
                      <button
                        key={preset.seconds}
                        type="button"
                        onClick={() => setDeadlineSeconds(preset.seconds)}
                        className={`rounded-xl border px-2 py-2 text-xs font-semibold cursor-pointer ${
                          deadlineSeconds === preset.seconds
                            ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    submitting !== null || !publicKey || showPlaceholderWarning
                  }
                  className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {submitting === "create_order"
                    ? "Locking Funds in Escrow..."
                    : "Lock USDC in Escrow"}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7">
              <OrderListSection
                title="Your Buyer Escrow Orders"
                emptyText="You haven't created any escrow orders yet."
                orders={myBuyerOrders}
                currentWallet={publicKey}
                nowSec={nowSec}
                submitting={submitting}
                onConfirm={handleConfirmDelivery}
                onRefund={handleRefund}
              />
            </div>
          </div>
        )}

        {/* TAB 3: VERIFY SALES HISTORY */}
        {activeTab === "verify" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Verify Farmer Sales History (Lender &amp; Co-op View)
              </h2>
              <p className="text-sm text-slate-500">
                Anyone can audit a farmer&apos;s tamper-proof on-chain sales
                record on Solana devnet before extending credit.
              </p>

              <form
                onSubmit={handleLookupFarmer}
                className="mt-4 flex flex-col gap-3 sm:flex-row"
              >
                <input
                  type="text"
                  value={lookupAddress}
                  onChange={(e) => setLookupAddress(e.target.value)}
                  placeholder="Enter Farmer Wallet Address"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
                {publicKey && (
                  <button
                    type="button"
                    onClick={() => setLookupAddress(publicKey.toBase58())}
                    className="shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Use My Wallet
                  </button>
                )}
                <button
                  type="submit"
                  disabled={lookupLoading || showPlaceholderWarning}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <Search className="h-4 w-4" />
                  {lookupLoading ? "Checking..." : "Verify On-Chain"}
                </button>
              </form>

              {lookupProfile && lookupProfilePda && (
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                      Verified Completed Sales
                    </span>
                    <div className="mt-1 text-3xl font-bold text-emerald-950">
                      {lookupProfile.completedSales.toString()}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                      Verified Volume
                    </span>
                    <div className="mt-1 text-3xl font-bold text-emerald-950">
                      ${formatUsdc(lookupProfile.totalVolume)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Proof Account (PDA)
                    </span>
                    <a
                      href={getExplorerAddressUrl(lookupProfilePda.toBase58())}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      {shortenAddress(lookupProfilePda.toBase58(), 6)}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            {lookupProfile && (
              <OrderListSection
                title="Farmer's On-Chain Order Ledger"
                emptyText="No orders found for this farmer."
                orders={lookupOrders}
                currentWallet={publicKey}
                nowSec={nowSec}
                submitting={submitting}
                onConfirm={handleConfirmDelivery}
                onRefund={handleRefund}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function OrderListSection({
  title,
  emptyText,
  orders,
  currentWallet,
  nowSec,
  submitting,
  onConfirm,
  onRefund,
}: {
  title: string;
  emptyText: string;
  orders: OrderWithKey[];
  currentWallet: PublicKey | null;
  nowSec: number;
  submitting: string | null;
  onConfirm: (order: OrderWithKey) => void;
  onRefund: (order: OrderWithKey) => void;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <History className="h-4 w-4 text-emerald-600" />
          {title}
        </h3>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
          {orders.length}
        </span>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((item) => {
            const addr = item.publicKey.toBase58();
            const status = getOrderStatusLabel(item.account.status);
            const isBuyer =
              currentWallet !== null && item.account.buyer.equals(currentWallet);
            const deadlineSec = item.account.deadline.toNumber();
            const deadlinePassed = nowSec >= deadlineSec;
            const remainingSec = Math.max(0, deadlineSec - nowSec);

            return (
              <div
                key={addr}
                className="rounded-xl border border-slate-200 p-4 hover:border-slate-300 transition"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {item.account.produce}
                      </span>
                      <span className="text-sm text-slate-500">
                        · {item.account.quantityKg.toString()} kg
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          status === "Completed"
                            ? "bg-emerald-100 text-emerald-800"
                            : status === "Refunded"
                              ? "bg-slate-200 text-slate-700"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {status}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <a
                        href={getExplorerAddressUrl(addr)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:underline"
                      >
                        Order: {shortenAddress(addr)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href={getExplorerAddressUrl(
                          item.account.farmer.toBase58()
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono hover:underline"
                      >
                        Farmer: {shortenAddress(item.account.farmer.toBase58())}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href={getExplorerAddressUrl(
                          item.account.buyer.toBase58()
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono hover:underline"
                      >
                        Buyer: {shortenAddress(item.account.buyer.toBase58())}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-lg font-bold text-slate-900">
                      ${formatUsdc(item.account.amount)}{" "}
                      <span className="text-xs font-medium text-slate-500">
                        USDC
                      </span>
                    </div>
                    {status === "Pending" && (
                      <div className="mt-0.5 flex items-center justify-end gap-1 text-xs text-slate-500">
                        <Clock className="h-3 w-3" />
                        {deadlinePassed
                          ? "Deadline passed (refundable)"
                          : `${Math.ceil(remainingSec / 60)}m left`}
                      </div>
                    )}
                  </div>
                </div>

                {status === "Pending" && isBuyer && (
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => onRefund(item)}
                      disabled={!deadlinePassed || submitting !== null}
                      title={
                        deadlinePassed
                          ? "Reclaim escrowed funds"
                          : "Available after delivery deadline passes"
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {submitting === `refund-${addr}`
                        ? "Refunding..."
                        : "Claim Refund"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onConfirm(item)}
                      disabled={submitting !== null}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      {submitting === `confirm-${addr}` ? (
                        "Confirming..."
                      ) : (
                        <>
                          <PackageCheck className="h-3.5 w-3.5" />
                          Confirm Delivery &amp; Release
                        </>
                      )}
                    </button>
                  </div>
                )}

                {status === "Completed" && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Settled to farmer &amp; recorded in FarmerProfile
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

import { AnchorProvider, BN, Idl, Program } from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";

export const DEFAULT_PROGRAM_ID =
  process.env.NEXT_PUBLIC_PROGRAM_ID ||
  "Harv3stPay111111111111111111111111111111111";

export const DEFAULT_RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

export const USDC_DECIMALS = 6;
export const ONE_USDC = 10 ** USDC_DECIMALS;

export function isPlaceholderProgramId(programIdStr: string): boolean {
  return programIdStr === "Harv3stPay111111111111111111111111111111111";
}

export function getExplorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

export function getExplorerAddressUrl(address: string): string {
  return `https://explorer.solana.com/address/${address}?cluster=devnet`;
}

export function shortenAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

export function formatUsdc(rawAmount: BN | number | bigint): string {
  const num =
    typeof rawAmount === "bigint"
      ? Number(rawAmount)
      : typeof rawAmount === "number"
        ? rawAmount
        : rawAmount.toNumber();
  return (num / ONE_USDC).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function getFarmerProfilePda(
  authority: PublicKey,
  programId: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("farmer"), authority.toBuffer()],
    programId
  );
}

export function getOrderPda(
  buyer: PublicKey,
  orderId: BN,
  programId: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("order"),
      buyer.toBuffer(),
      orderId.toArrayLike(Buffer, "le", 8),
    ],
    programId
  );
}

export function getVaultPda(
  orderPda: PublicKey,
  programId: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), orderPda.toBuffer()],
    programId
  );
}

export function createHarvestPayIdl(programId: string): Idl {
  return {
    address: programId,
    metadata: {
      name: "harvestpay",
      version: "0.1.0",
      spec: "0.1.0",
      description:
        "HarvestPay: Escrow payments and verifiable sales history for Nigerian farmers on Solana",
    },
    instructions: [
      {
        name: "init_farmer",
        discriminator: [57, 133, 91, 146, 37, 3, 214, 223],
        accounts: [
          { name: "farmer_profile", writable: true },
          { name: "authority", writable: true, signer: true },
          {
            name: "system_program",
            address: "11111111111111111111111111111111",
          },
        ],
        args: [],
      },
      {
        name: "create_order",
        discriminator: [141, 54, 37, 207, 237, 210, 250, 215],
        accounts: [
          { name: "buyer", writable: true, signer: true },
          { name: "farmer_profile" },
          { name: "mint" },
          { name: "buyer_token_account", writable: true },
          { name: "order", writable: true },
          { name: "vault", writable: true },
          { name: "token_program" },
          {
            name: "system_program",
            address: "11111111111111111111111111111111",
          },
        ],
        args: [
          { name: "order_id", type: "u64" },
          { name: "produce", type: "string" },
          { name: "quantity_kg", type: "u64" },
          { name: "amount", type: "u64" },
          { name: "deadline", type: "i64" },
        ],
      },
      {
        name: "confirm_delivery",
        discriminator: [11, 109, 227, 53, 179, 190, 88, 155],
        accounts: [
          { name: "buyer", writable: true, signer: true },
          { name: "order", writable: true },
          { name: "farmer_profile", writable: true },
          { name: "mint" },
          { name: "vault", writable: true },
          { name: "farmer_token_account", writable: true },
          { name: "token_program" },
        ],
        args: [],
      },
      {
        name: "refund",
        discriminator: [2, 96, 183, 251, 63, 208, 46, 46],
        accounts: [
          { name: "buyer", writable: true, signer: true },
          { name: "order", writable: true },
          { name: "mint" },
          { name: "vault", writable: true },
          { name: "buyer_token_account", writable: true },
          { name: "token_program" },
        ],
        args: [],
      },
    ],
    accounts: [
      {
        name: "FarmerProfile",
        discriminator: [167, 109, 11, 146, 241, 174, 172, 255],
      },
      {
        name: "Order",
        discriminator: [134, 173, 223, 185, 77, 86, 28, 51],
      },
    ],
    types: [
      {
        name: "FarmerProfile",
        type: {
          kind: "struct",
          fields: [
            { name: "authority", type: "pubkey" },
            { name: "completed_sales", type: "u64" },
            { name: "total_volume", type: "u64" },
            { name: "bump", type: "u8" },
          ],
        },
      },
      {
        name: "Order",
        type: {
          kind: "struct",
          fields: [
            { name: "buyer", type: "pubkey" },
            { name: "farmer", type: "pubkey" },
            { name: "mint", type: "pubkey" },
            { name: "produce", type: "string" },
            { name: "quantity_kg", type: "u64" },
            { name: "amount", type: "u64" },
            { name: "deadline", type: "i64" },
            { name: "status", type: { defined: { name: "OrderStatus" } } },
            { name: "order_id", type: "u64" },
            { name: "bump", type: "u8" },
          ],
        },
      },
      {
        name: "OrderStatus",
        type: {
          kind: "enum",
          variants: [
            { name: "Pending" },
            { name: "Completed" },
            { name: "Refunded" },
          ],
        },
      },
    ],
    errors: [
      {
        code: 6000,
        name: "InvalidProduce",
        msg: "Produce name must be between 1 and 64 bytes.",
      },
      {
        code: 6001,
        name: "InvalidQuantity",
        msg: "Quantity in kg must be greater than zero.",
      },
      {
        code: 6002,
        name: "InvalidAmount",
        msg: "Escrow amount must be greater than zero.",
      },
      {
        code: 6003,
        name: "InvalidDeadline",
        msg: "Delivery deadline must be in the future.",
      },
      {
        code: 6004,
        name: "OrderAlreadySettled",
        msg: "Order has already been settled.",
      },
      {
        code: 6005,
        name: "DeadlineNotReached",
        msg: "Delivery deadline has not passed yet.",
      },
      {
        code: 6006,
        name: "MathOverflow",
        msg: "Arithmetic overflow.",
      },
    ],
  } as unknown as Idl;
}

export interface FarmerProfileAccount {
  authority: PublicKey;
  completedSales: BN;
  totalVolume: BN;
  bump: number;
}

export type OrderStatusVariant =
  | { pending: Record<string, never> }
  | { completed: Record<string, never> }
  | { refunded: Record<string, never> };

export interface OrderAccount {
  buyer: PublicKey;
  farmer: PublicKey;
  mint: PublicKey;
  produce: string;
  quantityKg: BN;
  amount: BN;
  deadline: BN;
  status: OrderStatusVariant;
  orderId: BN;
  bump: number;
}

export function getOrderStatusLabel(
  status: OrderStatusVariant
): "Pending" | "Completed" | "Refunded" {
  if ("completed" in status) return "Completed";
  if ("refunded" in status) return "Refunded";
  return "Pending";
}

export function getReadonlyProgram(
  connection: Connection,
  programId: string
): Program {
  const dummyWallet = {
    publicKey: PublicKey.default,
    signTransaction: async () => {
      throw new Error("Readonly wallet");
    },
    signAllTransactions: async () => {
      throw new Error("Readonly wallet");
    },
  };
  const provider = new AnchorProvider(connection, dummyWallet, {
    commitment: "confirmed",
  });
  return new Program(createHarvestPayIdl(programId), provider);
}

export function getSignedProgram(
  connection: Connection,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  wallet: any,
  programId: string
): Program {
  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
  return new Program(createHarvestPayIdl(programId), provider);
}

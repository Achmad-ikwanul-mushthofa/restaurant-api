declare module "midtrans-client" {
  class Snap {
    constructor(options: {
      isProduction: boolean;
      serverKey: string;
      clientKey: string;
    });

    createTransaction(
      parameters: Record<string, unknown>
    ): Promise<{
      token: string;
      redirect_url: string;
    }>;
  }

  const midtransClient: {
    Snap: typeof Snap;
  };

  export default midtransClient;
}
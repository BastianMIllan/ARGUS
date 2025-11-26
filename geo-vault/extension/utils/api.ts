// API Client for GeoVault Backend

const API_URL = "https://argus-api-gpcu.onrender.com";

export const getServerConfig = async () => {
    const res = await fetch(`${API_URL}/config`);
    if (!res.ok) throw new Error("Failed to fetch server config");
    return await res.json();
};

export const registerUser = async (walletPublicKey: string) => {
    const res = await fetch(`${API_URL}/register-user`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            walletPublicKey
        })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "User registration failed");
    return data;
};

export const activateGeoGuard = async (
    walletPublicKey: string,
    location: { latitude: number; longitude: number }
) => {
    const res = await fetch(`${API_URL}/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            walletPublicKey,
            location
        })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Activation failed");
    return data;
};

export const registerVault = async (
    walletPublicKey: string,
    multisigPda: string,
    vaultPda: string
) => {
    const res = await fetch(`${API_URL}/register-vault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            walletPublicKey,
            multisigPda,
            vaultPda
        })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Vault registration failed");
    return data;
};

export const checkVaultExists = async (walletPublicKey: string) => {
    const res = await fetch(`${API_URL}/vault/${walletPublicKey}`);
    if (!res.ok) return null;
    return await res.json();
};

export const requestServerApproval = async (
    multisigPda: string,
    walletPublicKey: string,
    transactionIndex: string,
    location: { latitude: number; longitude: number }
) => {
    const res = await fetch(`${API_URL}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            multisigPda,
            walletPublicKey,
            transactionIndex,
            location
        })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Server approval failed");
    return data;
};

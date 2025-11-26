use anchor_lang::prelude::*;
use squads_multisig_program::cpi::accounts::TransactionApprove;
use squads_multisig_program::program::SquadsMultisigProgram;

declare_id!("HFnduspXpAhRsNUrYNSohCsXwcuHZfYKwPtXsq7MEcqH");

#[program]
pub mod geo_guard {
    use super::*;

    pub fn initialize_user(ctx: Context<InitializeUser>, home_zone_hash: [u8; 32]) -> Result<()> {
        let user_config = &mut ctx.accounts.user_config;
        user_config.owner = ctx.accounts.owner.key();
        user_config.home_zone_hash = home_zone_hash;
        user_config.bump = ctx.bumps.user_config;
        Ok(())
    }

    pub fn approve_transfer(ctx: Context<ApproveTransfer>, _proof: Vec<u8>) -> Result<()> {
        // 1. Verify the Proof (Dummy for now)
        // In real implementation, we would verify the Reclaim proof here.
        msg!("Verifying proof...");

        // 2. Check Context (Dummy)
        // require!(zone_hash == ctx.accounts.user_config.home_zone_hash, Error::WrongLocation);

        // 3. CPI to Squads
        // The PDA signs the transaction
        let seeds = &[
            b"user_config",
            ctx.accounts.user_config.owner.as_ref(),
            &[ctx.accounts.user_config.bump],
        ];
        let signer = &[&seeds[..]];

        let cpi_ctx = CpiContext::new_with_signer(
            ctx.accounts.squads_program.to_account_info(),
            TransactionApprove {
                multisig: ctx.accounts.multisig.to_account_info(),
                transaction: ctx.accounts.transaction.to_account_info(),
                member: ctx.accounts.user_config.to_account_info(), // The PDA is the member
            },
            signer,
        );

        squads_multisig_program::cpi::transaction_approve(cpi_ctx)?;

        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeUser<'info> {
    #[account(init, payer = owner, space = 8 + 32 + 32 + 1, seeds = [b"user_config", owner.key().as_ref()], bump)]
    pub user_config: Account<'info, UserConfig>,
    #[account(mut)]
    pub owner: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ApproveTransfer<'info> {
    #[account(seeds = [b"user_config", user_config.owner.as_ref()], bump = user_config.bump)]
    pub user_config: Account<'info, UserConfig>,
    /// CHECK: Squads multisig account
    #[account(mut)]
    pub multisig: AccountInfo<'info>,
    /// CHECK: Squads transaction account
    #[account(mut)]
    pub transaction: AccountInfo<'info>,
    pub squads_program: Program<'info, SquadsMultisigProgram>,
}

#[account]
pub struct UserConfig {
    pub owner: Pubkey,
    pub home_zone_hash: [u8; 32],
    pub bump: u8,
}

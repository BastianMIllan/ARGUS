import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { withAccelerate } from '@prisma/extension-accelerate';

async function main() {
  console.log("URL:", process.env.DATABASE_URL ? "Set" : "Not Set");
  try {
    const prisma = new PrismaClient().$extends(withAccelerate());
    
    console.log("Prisma initialized successfully");
    // Note: $connect is not available on extended client, it connects lazily or we can run a query
    // await prisma.$connect(); 
    // console.log("Prisma connected successfully");
    
    // Try a simple query
    const count = await prisma.user.count();
    console.log("User count:", count);
    
  } catch (e) {
    console.error("Error:", e);
  }
}

main();
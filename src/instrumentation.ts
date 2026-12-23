// Next.js 启动钩子：服务启动时初始化 cron 任务（节点释放/卖税/提现批次等）
// 见 https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { initCronJobs } = await import('@/tasks');
    await initCronJobs();
  }
}

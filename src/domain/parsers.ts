const compact = (text: string) => text.replace(/[，,\s]/g, '').replace(/％/g, '%')
export const isDisconnect = (text: string) => {
  const clean = compact(text)
  return !/拍卖|商城|交易|聊天/.test(clean) && /(?:与)?服务器(?:的)?连接(?:已(?:经)?)?(?:发生错误|断开|中断|丢失|失败)|(?:已(?:经)?)?与服务器断开(?:了)?连接|网络连接(?:已(?:经)?)?(?:断开|中断)|(?:网络异常|连接服务器失败).{0,10}(?:重新登[录陆]|返回登[录陆])/.test(clean)
}

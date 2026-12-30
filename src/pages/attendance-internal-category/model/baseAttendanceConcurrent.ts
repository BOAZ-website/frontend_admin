export function shouldShowConcurrentColumn(category: string): boolean {
  return category === 'SESSION' || category === 'ADV';
}

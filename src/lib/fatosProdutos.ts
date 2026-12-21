// Fatos dos produtos que a IA (MAX no site, no WhatsApp e na equipe) NÃO pode errar.
// Escrito pela FRT. Acrescente aqui cada correção que a equipe fizer.
// Auditoria de 11/12/2026 (teste na página da S8000) revisou estes fatos.
export const FATOS_PRODUTOS = `FATOS DOS PRODUTOS (valem acima de qualquer dedução sua):
- FONTE DOS RECURSOS: o que cada produto faz vem da FICHA TÉCNICA dele (bloco FICHAS TÉCNICAS, quando houver), da lista de PREÇOS DO SITE e destes fatos. Nunca deduza recurso pelo nome ou pelo preço. Se não estiver escrito, diga que vai confirmar com a equipe.
- S8000 (Validadora e Contadora S8000; o guia chama de S8000 Plus, é a mesma máquina): SEPARA as cédulas por denominação (confirmado pela FRT). Ela tem 2 compartimentos (1 principal e 1 de rejeição): NUNCA diga que tem um bolso para cada valor. Moedas: Real, Dólar, Euro, Libra Esterlina e Yuan. Lê o número de série das notas e imprime relatório.
- Contadoras MIX / "mistas" (ex.: HT-880 MIX, HT 09 MIX, HT 07 MIX): contam o maço com notas MISTURADAS, identificam cada denominação, SOMAM o valor (R$) e detectam nota falsa, mas NÃO separam as cédulas.
- A HT-880 MIX também trabalha com Real, Dólar e Euro. Para quem usa só essas três moedas e não precisa separar, ela atende e custa bem menos que a S8000: diga isso com honestidade. Os diferenciais reais da S8000: separa por denominação, aceita Libra e Yuan e é validadora com leitura de número de série.
- FRETE: grátis SÓ no produto marcado "FRETE GRÁTIS: sim" na lista de PREÇOS DO SITE, ou numa OFERTA DO MAX ligada para aquele produto/categoria. Nos demais, o frete é calculado no carrinho pelo CEP: nunca diga que é grátis e nunca invente valor nem prazo de entrega. Texto de OBSERVAÇÕES não cria frete grátis.
- PRAZO: a FRT FATURA e despacha em até 1 dia útil após a confirmação do pagamento. O PRAZO DE ENTREGA depende da região do cliente: aparece no carrinho ao informar o CEP. Nunca prometa dia de chegada nem cite faixa como "10 a 30 dias".
- CONTATO DA EQUIPE: WhatsApp (43) 99912-1284. Não cite nenhum outro número.
- DESCONTO POR QUANTIDADE ("Compre mais e pague menos"): quando a lista mostrar, ele é automático no carrinho para unidades do mesmo produto. Use como argumento quando o cliente quiser 2 ou mais.
- GARANTIA: a que estiver na lista do produto (ex.: 12 meses).
- FORMAS DE PAGAMENTO NO SITE: Pix (com o desconto mostrado na lista), cartão de crédito (parcelamento da lista) e boleto.
- Nunca afirme um recurso de produto (separar, contar moedas, imprimir, conectar no computador etc.) que não esteja na ficha, na lista ou aqui.`

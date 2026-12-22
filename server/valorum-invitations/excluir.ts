// Exclui um convite que ainda não foi aceito (ação 'delete_invite' da função valorum-invitations).
// Só apaga cadastro com origem "convite", papel member, sem nome de usuário, que nunca entrou e sem lançamentos.
// Nunca apaga a conta de quem pede, conta ativada, de administrador ou de compra.
// Ordem: primeiro o login (o link enviado deixa de funcionar), depois o cadastro e o controle de envio.
type Result={status:number;body:Record<string,unknown>};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// deno-lint-ignore no-explicit-any
export async function excluirConvite(server:any,admin:string,target:unknown):Promise<Result>{
 const fail=(status:number,error:string):Result=>({status,body:{error}});
 const userId=String(target??'');
 if(!UUID.test(userId))return fail(400,'Convite inválido.');
 if(userId===admin)return fail(409,'Você não pode excluir a sua própria conta.');
 const p=await server.from('valorum_profiles').select('*').eq('user_id',userId).maybeSingle();
 if(p.error)return fail(500,'Não foi possível verificar o convite.');
 if(!p.data)return fail(404,'Convite não encontrado. Atualize a lista.');
 if(p.data.role!=='member'||p.data.registration_source!=='invitation'||p.data.username)return fail(409,'Só é possível excluir convites que ainda não foram aceitos.');
 const u=await server.auth.admin.getUserById(userId);
 const login=u.error?null:u.data?.user??null;
 if(u.error&&u.error.status!==404&&!/not.?found/i.test(String(u.error.message??'')))return fail(500,'Não foi possível verificar o convite.');
 if(login?.last_sign_in_at)return fail(409,'A pessoa já entrou com este convite. Ele não pode mais ser excluído.');
 const d=await server.from('valorum_documents').select('user_id',{count:'exact',head:true}).eq('user_id',userId);
 if(d.error)return fail(500,'Não foi possível verificar o convite.');
 if(d.count)return fail(409,'Esta conta já tem lançamentos. O convite não pode ser excluído.');
 if(login){
  let del=await server.auth.admin.deleteUser(userId);
  if(del.error){
   // O cadastro pode impedir a exclusão do login (referência sem exclusão em cascata): tira o cadastro e tenta de novo.
   const rp=await server.from('valorum_profiles').delete().eq('user_id',userId);
   if(rp.error)return fail(500,'Não foi possível excluir o convite. Nada foi apagado.');
   del=await server.auth.admin.deleteUser(userId);
   if(del.error){
    const back=await server.from('valorum_profiles').insert(p.data);
    return fail(500,back.error?'O convite não foi excluído e o cadastro precisa ser conferido no Supabase.':'Não foi possível excluir o convite. Nada foi apagado.');
   }
  }
 }
 const rp=await server.from('valorum_profiles').delete().eq('user_id',userId);
 if(rp.error)return fail(500,'O link do convite foi desativado, mas o cadastro continua na lista. Tente excluir de novo.');
 await server.from('valorum_invitation_delivery').delete().eq('email',p.data.email);
 return {status:200,body:{deleted:true,email:p.data.email}};
}

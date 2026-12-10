import {EditorView,keymap,lineNumbers,highlightActiveLine,highlightActiveLineGutter,drawSelection} from '@codemirror/view'
import {EditorState} from '@codemirror/state'
import {defaultKeymap,indentWithTab,history,historyKeymap} from '@codemirror/commands'
import {javascript} from '@codemirror/lang-javascript'
import {indentOnInput,syntaxHighlighting,defaultHighlightStyle,bracketMatching,syntaxTree} from '@codemirror/language'
import {closeBrackets,closeBracketsKeymap} from '@codemirror/autocomplete'

export function createEditor(parent,doc,change,apply){
 const view=new EditorView({parent,state:EditorState.create({doc,extensions:[
   lineNumbers(),history(),drawSelection(),highlightActiveLine(),highlightActiveLineGutter(),
   javascript(),syntaxHighlighting(defaultHighlightStyle),indentOnInput(),bracketMatching(),closeBrackets(),
   EditorView.lineWrapping,EditorState.tabSize.of(2),
   EditorView.contentAttributes.of({'aria-label':'JavaScript code',autocapitalize:'off',spellcheck:'false',autocorrect:'off'}),
   keymap.of([{key:'Mod-Enter',run:()=>{apply();return true}},indentWithTab,...closeBracketsKeymap,...defaultKeymap,...historyKeymap]),
   EditorView.updateListener.of(u=>{if(u.docChanged)change(u.state.doc.toString())})
 ]})})
 return {
   destroy:()=>view.destroy(),measure:()=>view.requestMeasure(),focus:()=>view.focus(),
   syntaxError(){
     let line
     syntaxTree(view.state).iterate({enter(n){
       if(!line&&n.type.isError)line=view.state.doc.lineAt(n.from).number
     }})
     if(line)return 'Check the JavaScript near line '+line+'.'
   }
 }
}

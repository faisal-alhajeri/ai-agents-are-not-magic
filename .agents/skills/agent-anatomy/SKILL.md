--- 
name: agent-anatomy
description: used when the task needs the agent anatomy ui 
--- 

agent anatomy ui is simple reusable ui that demonstrates how the agent-llm-tools work
what we want is ui that has 4 parts 

1 4 4  
2 4 4 
3 4 4 

1- should be the llm panel, it will glow when llm is thinking, and when answer happen it should write its answer there 
2- the agent panel it should glow when the agent is doing stuff (tool calling for example)
3- the tools panel it should glow the currently used tool, user can from there activate and deactivate tools (will not be given to the agent)
4- the playground tool, user can put here any thing he want to show 

code should be in the common dir 

the library should be in js that loads into an element and exposes a way to add tools 

simple usage: 
agent that solve maze problem 
the tools will be move with params (up, down, left, right) 
in the playground the player will be in maze and when the tool call happen he will move 


